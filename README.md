# QPSTEMPC LINK

QPSTEMPC LINK is an integrated cooperative operations platform for QPSTEMPC. It provides staff workflows, department workspaces, member communications, online services, dormitel reservations, reporting, and public member-facing pages.

## Technology

- React 19
- TypeScript
- Vite
- Express
- SQLite
- WebSocket real-time updates
- PWA support

## Requirements

- Node.js 22 or later
- npm

## Setup

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Create a local environment file from `.env.example`:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Configure persistent security settings before deployment. Production starts require `SESSION_SIGNING_SECRET` and `MFA_ENCRYPTION_KEY`.

4. Start the development server:

   ```powershell
   npm run dev
   ```

The server listens on port 3000 by default.

## Commands

```powershell
npm run dev       # Start the API and Vite development server
npm run build     # Build the production frontend
npm start         # Start the production server
npm run lint      # Run TypeScript validation
npm test          # Run the automated test suite
npm run clean     # Remove generated build and server artifacts
```

## Production

1. Set `NODE_ENV=production`.
2. Set persistent values for `SESSION_SIGNING_SECRET`, `MFA_ENCRYPTION_KEY`, `DATABASE_PATH`, `STORAGE_ROOT`, and `BACKUP_DIR`.
3. Build and start the application:

   ```powershell
   npm run build
   npm start
   ```

Operational procedures and technical documentation are available in [docs](D:/Mikel_Files/qpstempc-link/docs).
