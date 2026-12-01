import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { inventoryService } from '../modules/inventory/inventory.service';

export const RESERVATION_QUEUE_NAME = 'reservation-expiry';

export function startReservationWorker() {
  const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });

  const queue = new Queue(RESERVATION_QUEUE_NAME, { connection });
  queue
    .upsertJobScheduler(
      'expire-stale-reservations',
      { every: 60_000 },
      { name: 'expire-stale', data: {} }
    )
    .catch((err) => logger.warn({ err }, 'Failed to schedule reservation expiry job'));

  const worker = new Worker(
    RESERVATION_QUEUE_NAME,
    async () => {
      const expired = await inventoryService.expireStaleReservations();
      if (expired > 0) {
        logger.info({ expired }, 'Expired stale stock reservations');
      }
      return { expired };
    },
    { connection }
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Reservation expiry worker job failed');
  });

  return { queue, worker, connection };
}
