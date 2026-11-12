import { Controller, Get, Module } from '@nestjs/common';
import { ServiceTokenGuard } from './runtime';
import { ProductBoundaryController } from './product-boundary.controller';
import { ProductBoundaryClient } from './product-boundary.client';
import { ProductAccessGuard, TrustedIdentityResolver } from './product-access';

@Controller()
export class GatewayController {
  @Get('health') health() { return { status: 'ok', service: 'api-gateway' }; }
  @Get('api/v1') info() {
    return { service: 'maestro-ai', apiVersion: 1, status: 'foundation', tenantRoutesEnabled: false };
  }
}
@Module({
  controllers: [GatewayController, ProductBoundaryController],
  providers: [ServiceTokenGuard, ProductBoundaryClient, ProductAccessGuard, TrustedIdentityResolver],
})
export class AppModule {}
