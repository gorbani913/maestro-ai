import { Controller, Get, INestApplication, UseGuards } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { correlation, ServiceTokenGuard } from '../src/runtime';

@Controller()
class TestController {
  @Get('health') health() { return { status: 'ok' }; }
  @Get('internal') @UseGuards(ServiceTokenGuard) internal() { return { status: 'ok' }; }
}
describe('HTTP trust and correlation boundary', () => {
  let app: INestApplication;
  const token = 'x'.repeat(48);
  beforeAll(async () => {
    process.env.INTERNAL_SERVICE_TOKEN = token;
    const module = await Test.createTestingModule({ controllers: [TestController], providers: [ServiceTokenGuard] }).compile();
    app = module.createNestApplication();
    app.use(correlation);
    await app.init();
  });
  afterAll(async () => { await app.close(); });
  it('serves health and preserves a valid correlation ID', async () => {
    const id = '00000000-0000-4000-8000-000000000002';
    const res = await request(app.getHttpServer()).get('/health').set('x-correlation-id', id).expect(200);
    expect(res.headers['x-correlation-id']).toBe(id);
  });
  it('replaces unsafe correlation input', async () => {
    const res = await request(app.getHttpServer()).get('/health').set('x-correlation-id', 'unsafe').expect(200);
    expect(res.headers['x-correlation-id']).toMatch(/^[a-f0-9-]{36}$/);
  });
  it('never treats tenant headers as service authentication', async () => {
    await request(app.getHttpServer()).get('/internal').set('x-tenant-id', 'synthetic').expect(401);
    await request(app.getHttpServer()).get('/internal').set('authorization', 'Bearer wrong').expect(401);
    await request(app.getHttpServer()).get('/internal').set('authorization', 'Bearer ' + token).expect(200);
  });
});
