#!/usr/bin/env tsx
import { connectDatabase, disconnectDatabase } from '../database/database.js';
import { logger } from '../logger/logger.js';
import { productService } from '../services/catalog/product.service.js';

const pollIntervalMs = Math.max(250, Number(process.env.PRODUCT_PUBLICATION_POLL_INTERVAL_MS ?? 5_000));
const batchSize = Math.max(1, Math.min(100, Number(process.env.PRODUCT_PUBLICATION_BATCH_SIZE ?? 20)));
let isPolling = false;
let isStopping = false;

async function poll(): Promise<void> {
  if (isPolling || isStopping) return;
  isPolling = true;
  try {
    const published = await productService.publishDueProducts(new Date(), batchSize);
    if (published > 0) logger.info({ published }, 'Due products published');
  } catch (err) {
    logger.error({ err }, 'Product publication scheduler poll failed; persisted schedules will be retried');
  } finally {
    isPolling = false;
  }
}

async function main(): Promise<void> {
  await connectDatabase();
  logger.info({ pollIntervalMs, batchSize }, 'Product publication worker started; persisted schedules are recovered on startup');
  await poll();
  const timer = setInterval(() => void poll(), pollIntervalMs);
  const shutdown = async (signal: string) => {
    if (isStopping) return;
    isStopping = true;
    clearInterval(timer);
    logger.info({ signal }, 'Stopping product publication worker');
    while (isPolling) await new Promise((resolve) => setTimeout(resolve, 50));
    await disconnectDatabase();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch(async (err) => {
  logger.fatal({ err }, 'Product publication worker failed to start');
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});
