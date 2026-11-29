import { PrismaClient } from '@prisma/client';

function resolvePostgresUrl(): string {
  const raw = (process.env.DATABASE_URL ?? '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();

  if (!raw || !/^postgres(ql)?:\/\//i.test(raw)) {
    throw new Error(
      'DATABASE_URL must be set to a valid PostgreSQL/Neon connection string (postgresql://...).'
    );
  }

  try {
    const parsed = new URL(raw);
    if (parsed.hostname.includes('-pooler.') && !parsed.searchParams.has('pgbouncer')) {
      parsed.searchParams.set('pgbouncer', 'true');
    }
    return parsed.toString();
  } catch {
    return raw;
  }
}

export function getDirectMigrationUrl(connectionUrl: string): string {
  try {
    const parsed = new URL(connectionUrl);
    if (parsed.hostname.includes('-pooler.')) {
      parsed.hostname = parsed.hostname.replace('-pooler.', '.');
    }
    parsed.searchParams.delete('pgbouncer');
    return parsed.toString();
  } catch {
    return connectionUrl;
  }
}

const resolvedDbUrl = resolvePostgresUrl();
process.env.DATABASE_URL = resolvedDbUrl;

declare global {
  var __prismaClient: PrismaClient | undefined;
}

export const prisma: PrismaClient =
  globalThis.__prismaClient ??
  new PrismaClient({
    datasources: {
      db: {
        url: resolvedDbUrl,
      },
    },
    log: ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalThis.__prismaClient = prisma;
}
