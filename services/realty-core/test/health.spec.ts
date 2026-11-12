import { ServiceUnavailableException } from '@nestjs/common';
import { RealtyService } from '../src/app.module';
import { createPool } from '../src/runtime';

jest.mock('../src/runtime', () => ({
  ...jest.requireActual('../src/runtime'), createPool: jest.fn(),
}));
describe('Realty database readiness', () => {
  const pool = { query: jest.fn(), end: jest.fn() };
  beforeEach(() => {
    jest.clearAllMocks();
    pool.query.mockResolvedValue({ rows: [] });
    (createPool as jest.Mock).mockReturnValue(pool);
  });
  it('checks the owned database and closes its pool', async () => {
    const service = new RealtyService();
    await service.onModuleInit();
    expect(await service.health()).toEqual({ status: 'ok', service: 'realty-core', database: 'ok' });
    await service.onModuleDestroy();
    expect(pool.query).toHaveBeenCalledWith('SELECT 1');
    expect(pool.end).toHaveBeenCalledTimes(1);
  });
  it('reports 503 on a database failure', async () => {
    const service = new RealtyService();
    pool.query.mockRejectedValue(new Error('synthetic outage'));
    await expect(service.health()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
