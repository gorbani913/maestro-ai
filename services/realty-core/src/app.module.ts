import { Controller, Get, Injectable, Module, OnModuleDestroy, OnModuleInit, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { createPool, ServiceTokenGuard } from './runtime';

@Injectable()
export class RealtyService implements OnModuleInit, OnModuleDestroy {
  private readonly pool = createPool();
  async onModuleInit() { await this.pool.query('SELECT 1'); }
  async onModuleDestroy() { await this.pool.end(); }
  async health() {
    try {
      await this.pool.query('SELECT 1');
      return { status: 'ok', service: 'realty-core', database: 'ok' };
    } catch { throw new ServiceUnavailableException(); }
  }
}
@Controller()
export class RealtyController {
  constructor(private readonly service: RealtyService) {}
  @Get('health') health() { return this.service.health(); }
  @Get('api/v1/internal/capabilities')
  @UseGuards(ServiceTokenGuard)
  capabilities() { return { product: 'realty', service: 'realty-core', customerDataEnabled: false }; }
}
@Module({ controllers: [RealtyController], providers: [RealtyService, ServiceTokenGuard] })
export class AppModule {}
