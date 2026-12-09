import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { loadSecrets } from './load-secrets.js';

async function bootstrap() {
  // Must run before the app is created, because PrismaService reads DATABASE_URL in its constructor.
  await loadSecrets();

  const app = await NestFactory.create(AppModule);

  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins.length > 0 ? origins : false });
  app.enableShutdownHooks();

  // On Lambda, the Lambda Web Adapter forwards requests to this port (PORT=8080 in the Dockerfile).
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
