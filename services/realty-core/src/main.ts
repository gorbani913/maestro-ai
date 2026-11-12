import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { correlation, JsonLogger, log, SafeExceptionFilter, validateServiceToken } from './runtime';

async function bootstrap() {
  validateServiceToken();
  const app = await NestFactory.create(AppModule, { logger: new JsonLogger() });
  app.use(helmet());
  app.use(correlation);
  app.useGlobalFilters(new SafeExceptionFilter());
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
}
bootstrap().catch(() => {
  log('fatal', 'startup_failed');
  process.exit(1);
});
