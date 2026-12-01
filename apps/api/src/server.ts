import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import { startReservationWorker } from './jobs/reservationWorker';

const app = createApp();

const server = app.listen(env.API_PORT, () => {
  logger.info({ port: env.API_PORT }, 'MarketSphere API listening');
});

let workerHandle: ReturnType<typeof startReservationWorker> | null = null;
if (env.NODE_ENV !== 'test') {
  try {
    workerHandle = startReservationWorker();
  } catch (err) {
    logger.warn({ err }, 'Reservation worker could not start (Redis may be unavailable)');
  }
}

async function shutdown(signal: string) {
  logger.info({ signal }, 'Graceful shutdown initiated');
  server.close(async () => {
    if (workerHandle) {
      await workerHandle.worker.close().catch(() => {});
      await workerHandle.queue.close().catch(() => {});
      workerHandle.connection.disconnect();
    }
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
