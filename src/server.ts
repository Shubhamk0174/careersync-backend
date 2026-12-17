import type http from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { getEnv } from './config/env.js';
import { getLogger } from './utils/logger.js';

let server: http.Server | null = null;
let isShuttingDown = false;

async function shutdown(signal: string, exitCode = 0): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  const logger = getLogger();
  logger.info({ signal }, 'Graceful shutdown initiated');

  const forceTimeout = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10_000);
  forceTimeout.unref();

  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server?.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
    }

    await disconnectDatabase();
    logger.info('Database disconnected and HTTP server closed cleanly');
    clearTimeout(forceTimeout);
    process.exit(exitCode);
  } catch (error) {
    logger.error({ err: error }, 'Error during graceful shutdown');
    clearTimeout(forceTimeout);
    process.exit(1);
  }
}

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const logger = getLogger();

  await connectDatabase();
  logger.info('Connected to PostgreSQL database');

  const app = createApp();
  server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, environment: env.NODE_ENV },
      `CareerSync backend listening on port ${env.PORT}`,
    );
  });

  server.on('error', (error) => {
    logger.error({ err: error }, 'HTTP server error');
    void shutdown('SERVER_ERROR', 1);
  });
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM', 0);
});

process.on('SIGINT', () => {
  void shutdown('SIGINT', 0);
});

process.on('unhandledRejection', (reason) => {
  getLogger().error({ err: reason }, 'Unhandled promise rejection');
  void shutdown('UNHANDLED_REJECTION', 1);
});

process.on('uncaughtException', (error) => {
  getLogger().fatal({ err: error }, 'Uncaught exception');
  void shutdown('UNCAUGHT_EXCEPTION', 1);
});

bootstrap().catch((error) => {
  console.error('Failed to start CareerSync backend:', error);
  process.exit(1);
});
