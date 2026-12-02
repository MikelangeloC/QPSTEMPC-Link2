import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { createApp } from './src/server/app.ts';
import { getConfig } from './src/server/config.ts';
import { backupDatabaseFile, checkpointDatabase, openDatabase, validateDatabaseReadiness } from './src/server/db/connection.ts';
import { getMigrationPreflight, runMigrationsAndSeed } from './src/server/db/migrations.ts';
import { attachMessagingWebSocket } from './src/server/realtime/wsHub.ts';
import { startAutomationScheduler, stopAutomationScheduler } from './src/server/services/automationScheduler.ts';

function parseCliServerArgs(argv: string[]): { port?: number; host?: string } {
  let port: number | undefined;
  let host: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if ((arg === '--port' || arg === '-p') && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        port = parsed;
      }
      i += 1;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        port = parsed;
      }
    } else if (arg === '--host' && argv[i + 1]) {
      host = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--host=')) {
      host = arg.slice('--host='.length);
    }
  }
  return { port, host };
}

async function bootstrapServer() {
  const cliArgs = parseCliServerArgs(process.argv.slice(2));
  const config = getConfig(cliArgs.port ? { port: cliArgs.port } : undefined);
  const listenHost = cliArgs.host || process.env.HOST || '0.0.0.0';
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');

  if (config.nodeEnv === 'production' && !fs.existsSync(distIndexPath)) {
    throw new Error(
      `FATAL: Production frontend build artifact not found at "${distIndexPath}". Run "npm run build" before starting in production mode.`
    );
  }

  const db = openDatabase(config.databasePath, {
    requireExisting: config.requireExistingDatabase,
  });

  const migrationPreflight = getMigrationPreflight(db);
  if (migrationPreflight.missingVersions.length > 0) {
    throw new Error(
      `FATAL: Database contains migration versions not known to this release: ${migrationPreflight.missingVersions.join(', ')}`
    );
  }
  if (migrationPreflight.pendingVersions.length > 0 && config.nodeEnv === 'production') {
    fs.mkdirSync(config.backupDir, { recursive: true });
    const preMigrationBackup = path.join(
      config.backupDir,
      `qpstempc-link-pre-migration-${Date.now()}.sqlite`
    );
    await backupDatabaseFile(db, preMigrationBackup);
  }

  runMigrationsAndSeed(db);
  checkpointDatabase(db, 'TRUNCATE');
  const readiness = validateDatabaseReadiness(db);
  if (!readiness.ready) {
    throw new Error(
      `FATAL: Database readiness failed after migrations (integrity=${readiness.integrityCheck}, foreignKeyViolations=${readiness.foreignKeyViolations}).`
    );
  }

  const app = createApp(db, config);
  const server = http.createServer(app);
  let viteServer: ViteDevServer | null = null;

  if (config.nodeEnv === 'production') {
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(distIndexPath);
    });
  } else {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    viteServer = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server },
        ws: { server },
        watch: disableHmr ? null : undefined,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  }

  const wss = attachMessagingWebSocket(server, db);
  if (!config.disableAutoBackup) {
    const initialDelayMs = config.nodeEnv === 'production' ? 5_000 : 30_000;
    startAutomationScheduler(db, config, 60_000, initialDelayMs);
  }

  server.on('error', (err) => {
    console.error('[QPSTEMPC LINK] HTTP server error:', err);
  });

  server.listen(config.port, listenHost, () => {
    console.log(`[QPSTEMPC LINK] Server listening on http://${listenHost}:${config.port} (${config.nodeEnv})`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[QPSTEMPC LINK] Received ${signal}; draining connections...`);

    const forceExitTimer = setTimeout(() => {
      console.error('[QPSTEMPC LINK] Forced shutdown after 5s grace period.');
      try {
        checkpointDatabase(db, 'TRUNCATE');
        db.close();
      } catch {
        // ignore
      }
      process.exit(1);
    }, 5_000);
    forceExitTimer.unref();

    stopAutomationScheduler();
    for (const client of wss.clients) {
      try {
        client.close(1001, 'Server shutting down');
      } catch {
        // ignore
      }
    }
    wss.close();

    const closeVite = viteServer ? viteServer.close().catch(() => undefined) : Promise.resolve();
    void closeVite.finally(() => {
      server.close(() => {
        try {
          checkpointDatabase(db, 'TRUNCATE');
          db.close();
        } catch {
          // ignore
        }
        clearTimeout(forceExitTimer);
        process.exit(0);
      });
      server.closeIdleConnections?.();
      server.closeAllConnections?.();
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrapServer().catch((err) => {
  console.error('[QPSTEMPC LINK] Fatal startup error:', err);
  process.exit(1);
});
