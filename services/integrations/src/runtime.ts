import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import {
  ArgumentsHost, Catch, CanActivate, ExceptionFilter, ExecutionContext,
  HttpException, Injectable, LoggerService, UnauthorizedException,
} from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { Pool } from 'pg';

const context = new AsyncLocalStorage<{ correlationId: string }>();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function correlation(req: Request, res: Response, next: NextFunction) {
  const supplied = req.header('x-correlation-id');
  const correlationId = supplied && uuid.test(supplied) ? supplied : randomUUID();
  res.setHeader('x-correlation-id', correlationId);
  context.run({ correlationId }, () => {
    res.on('finish', () => log('info', 'http_request', { correlationId, method: req.method, statusCode: res.statusCode }));
    next();
  });
}
export function correlationId(): string {
  return context.getStore()?.correlationId ?? randomUUID();
}
export function log(level: string, message: string, fields: Record<string, unknown> = {}) {
  process.stdout.write(JSON.stringify({
    timestamp: new Date().toISOString(), level, service: process.env.SERVICE_NAME,
    correlationId: context.getStore()?.correlationId ?? null, message, ...fields,
  }) + '\n');
}
export class JsonLogger implements LoggerService {
  log(message: unknown) { log('info', typeof message === 'string' ? message : 'application_log'); }
  error() { log('error', 'framework_error'); }
  warn(message: unknown) { log('warn', typeof message === 'string' ? message : 'application_warning'); }
  debug() {}
  verbose() {}
  fatal() { log('fatal', 'framework_fatal'); }
}
@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const statusCode = error instanceof HttpException ? error.getStatus() : 500;
    log(statusCode >= 500 ? 'error' : 'warn', 'request_rejected', { statusCode });
    host.switchToHttp().getResponse<Response>().status(statusCode).json({
      statusCode, message: statusCode >= 500 ? 'Service unavailable' : 'Request rejected',
      correlationId: correlationId(),
    });
  }
}
export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error('Missing required configuration: ' + name);
  return value;
}
export function validateServiceToken() {
  if (required('INTERNAL_SERVICE_TOKEN').length < 32) throw new Error('Service token must contain at least 32 characters');
}
@Injectable()
export class ServiceTokenGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const expected = Buffer.from('Bearer ' + required('INTERNAL_SERVICE_TOKEN'));
    const raw = ctx.switchToHttp().getRequest<Request>().header('authorization') ?? '';
    const actual = Buffer.from(raw);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new UnauthorizedException();
    return true;
  }
}
export function createPool(): Pool {
  return new Pool({
    host: required('DB_HOST'), port: Number(process.env.DB_PORT ?? 5432),
    database: required('DB_NAME'), user: required('DB_USER'), password: required('DB_PASSWORD'),
    max: 5, connectionTimeoutMillis: 3000, statement_timeout: 5000, idleTimeoutMillis: 30000,
  });
}
