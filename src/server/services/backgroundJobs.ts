import crypto from 'node:crypto';

export type BackgroundJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface BackgroundJobRecord<TResult = unknown> {
  id: string;
  type: 'broadcast_import' | 'broadcast_send';
  status: BackgroundJobStatus;
  processed: number;
  total: number;
  percent: number;
  createdBy: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  result?: TResult;
  error?: string;
}

const JOB_RETENTION_MS = 60 * 60 * 1000; // 1 hour
const jobs = new Map<string, BackgroundJobRecord>();

function pruneExpiredJobs() {
  const cutoff = Date.now() - JOB_RETENTION_MS;
  for (const [id, job] of jobs.entries()) {
    if (job.finishedAt && Date.parse(job.finishedAt) < cutoff) {
      jobs.delete(id);
    }
  }
}

export function getBackgroundJob(jobId: string): BackgroundJobRecord | null {
  pruneExpiredJobs();
  return jobs.get(jobId) ?? null;
}

export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

export function startBackgroundJob<TResult>(params: {
  type: BackgroundJobRecord['type'];
  total: number;
  createdBy: number;
  runner: (updateProgress: (processed: number, total?: number) => void) => Promise<TResult>;
}): BackgroundJobRecord<TResult> {
  pruneExpiredJobs();
  const id = `job_${crypto.randomBytes(8).toString('hex')}`;
  const job: BackgroundJobRecord<TResult> = {
    id,
    type: params.type,
    status: 'queued',
    processed: 0,
    total: Math.max(0, params.total),
    percent: params.total === 0 ? 100 : 0,
    createdBy: params.createdBy,
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
  };
  jobs.set(id, job);

  const updateProgress = (processed: number, nextTotal?: number) => {
    if (typeof nextTotal === 'number') {
      job.total = Math.max(0, nextTotal);
    }
    job.processed = Math.max(0, processed);
    job.percent =
      job.total > 0 ? Math.min(100, Math.round((job.processed / job.total) * 100)) : 100;
  };

  setImmediate(async () => {
    job.status = 'running';
    job.startedAt = new Date().toISOString();
    try {
      const result = await params.runner(updateProgress);
      job.processed = job.total;
      job.percent = 100;
      job.status = 'completed';
      job.result = result;
      job.finishedAt = new Date().toISOString();
    } catch (err) {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : 'Background job failed.';
      job.finishedAt = new Date().toISOString();
    }
  });

  return job;
}
