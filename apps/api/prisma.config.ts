// Config for the Prisma CLI (generate, migrate, studio). The running app does not read this file.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Migrations need a direct (non-pooled) connection. Neon's pooler runs
    // PgBouncer in transaction mode, which breaks some migration statements.
    // Locally, both variables can point at the same database.
    url: process.env['DIRECT_URL'] ?? process.env['DATABASE_URL'],
  },
});
