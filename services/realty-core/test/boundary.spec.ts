import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { RealtyController, RealtyService } from '../src/app.module';
import { correlation, ServiceTokenGuard } from '../src/runtime';

describe('Realty HTTP boundary', () => {
  let app: INestApplication;
  const token = 'r'.repeat(48);
  beforeAll(async () => {
    process.env.INTERNAL_SERVICE_TOKEN = token;
    const module = await Test.createTestingModule({
      controllers: [RealtyController],
      providers: [ServiceTokenGuard, { provide: RealtyService, useValue: {
        health: async () => ({ status: 'ok', service: 'realty-core', database: 'ok' }),
      } }],
    }).compile();
    app = module.createNestApplication();
    app.use(correlation);
    await app.init();
  });
  afterAll(async () => { await app.close(); });
  it('serves health with a request correlation ID', async () => {
    const id = '00000000-0000-4000-8000-000000000002';
    const response = await request(app.getHttpServer()).get('/health').set('x-correlation-id', id).expect(200);
    expect(response.headers['x-correlation-id']).toBe(id);
    expect(response.body.service).toBe('realty-core');
  });
  it('requires the destination service credential regardless of tenant/product claims', async () => {
    await request(app.getHttpServer()).get('/api/v1/internal/capabilities')
      .set('x-tenant-id', 'synthetic').set('x-products', 'complete').expect(401);
    await request(app.getHttpServer()).get('/api/v1/internal/capabilities')
      .set('authorization', 'Bearer wrong').expect(401);
  });
  it('returns only the Realty boundary projection', async () => {
    await request(app.getHttpServer()).get('/api/v1/internal/capabilities')
      .set('authorization', 'Bearer ' + token).expect(200, {
        product: 'realty', service: 'realty-core', customerDataEnabled: false,
      });
  });
  it('has no mortgage-only data or generic cross-service proxy routes', async () => {
    for (const path of ['/api/v1/realty/borrowers', '/api/v1/mortgage/borrowers', '/api/v1/internal/borrowers']) {
      await request(app.getHttpServer()).get(path).set('authorization', 'Bearer ' + token).expect(404);
    }
  });
});
