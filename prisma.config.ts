import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

const hasDirectUrl = Boolean(process.env.DIRECT_URL?.trim());
const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());
const hasShadowUrl = Boolean(process.env.SHADOW_DATABASE_URL?.trim());

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  ...(hasDirectUrl || hasDatabaseUrl
    ? {
        datasource: {
          url: hasDirectUrl ? env('DIRECT_URL') : env('DATABASE_URL'),
          ...(hasShadowUrl ? { shadowDatabaseUrl: env('SHADOW_DATABASE_URL') } : {}),
        },
      }
    : {}),
});
