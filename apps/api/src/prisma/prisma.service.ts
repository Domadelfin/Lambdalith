import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

/**
 * A single PrismaClient per Lambda execution environment.
 *
 * Nest creates this once at cold start, and warm invocations reuse it (and its
 * connection). A Lambda instance handles one request at a time, so `max: 1`
 * keeps each instance to one Postgres connection. When many instances run at
 * once, the database pooler (Neon's "-pooler" host) absorbs them.
 *
 * Prisma connects lazily on the first query instead of at startup. This keeps
 * cold starts fast, and /health responds even if the database is down.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg({
        connectionString: process.env.DATABASE_URL,
        max: 1,
        idleTimeoutMillis: 60_000,
      }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
