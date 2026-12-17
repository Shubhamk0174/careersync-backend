import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { getEnv } from './env.js';
import { type Prisma, PrismaClient } from '../generated/prisma/client.js';

export type DbClient = PrismaClient | Prisma.TransactionClient;

interface DatabaseSingleton {
  prisma: PrismaClient;
  pool: pg.Pool;
}

const globalForDb = globalThis as unknown as {
  careerSyncDb?: DatabaseSingleton;
};

function resolveSslConfig(connectionString: string): pg.PoolConfig['ssl'] {
  if (connectionString.includes('sslmode=disable')) {
    return false;
  }

  const requiresSsl =
    connectionString.includes('sslmode=require') ||
    connectionString.includes('sslmode=verify-full') ||
    connectionString.includes('supabase.com') ||
    connectionString.includes('supabase.co');

  if (!requiresSsl) {
    return undefined;
  }

  return {
    rejectUnauthorized: connectionString.includes('sslmode=verify-full'),
  };
}

function createDatabaseSingleton(): DatabaseSingleton {
  const env = getEnv();
  const isServerless = Boolean(process.env.VERCEL);

  const ssl = resolveSslConfig(env.DATABASE_URL);
  const pool = new pg.Pool({
    connectionString: env.DATABASE_URL,
    ...(ssl !== undefined ? { ssl } : {}),
    max: isServerless ? 5 : 20,
    idleTimeoutMillis: isServerless ? 10_000 : 30_000,
    connectionTimeoutMillis: 10_000,
  });

  // Detached getLogger() (src/utils/logger.ts) for Vercel compatibility; log pool errors via stderr.
  pool.on('error', (error) => {
    console.error('Unexpected PostgreSQL pool error:', error);
  });

  const adapter = new PrismaPg(pool, { disposeExternalPool: true });

  // Detached prisma.$on('error' | 'warn') Pino listeners for Vercel serverless compatibility.
  const prisma = new PrismaClient({
    adapter,
    errorFormat: env.NODE_ENV === 'production' ? 'minimal' : 'pretty',
  });

  return { prisma, pool };
}

export function getDb(): PrismaClient {
  if (!globalForDb.careerSyncDb) {
    globalForDb.careerSyncDb = createDatabaseSingleton();
  }
  return globalForDb.careerSyncDb.prisma;
}

export async function connectDatabase(): Promise<void> {
  const db = getDb();
  await db.$connect();
  await db.$queryRaw`SELECT 1`;
}

export async function disconnectDatabase(): Promise<void> {
  const instance = globalForDb.careerSyncDb;
  if (!instance) {
    return;
  }

  globalForDb.careerSyncDb = undefined;
  await instance.prisma.$disconnect();

  if (!instance.pool.ended) {
    await instance.pool.end();
  }
}

export async function checkDatabaseHealth(): Promise<boolean> {
  try {
    const db = getDb();
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
