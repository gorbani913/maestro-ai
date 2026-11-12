import { Controller, Get, UseGuards } from '@nestjs/common';
import { ProductAccessGuard, RequireProductAccess } from './product-access';
import { ProductBoundaryClient } from './product-boundary.client';

@Controller('api/v1')
@UseGuards(ProductAccessGuard)
export class ProductBoundaryController {
  constructor(private readonly client: ProductBoundaryClient) {}

  @Get('mortgage/capabilities')
  @RequireProductAccess('mortgage', 'mortgage.capabilities.read')
  mortgage() { return this.client.capabilities('mortgage'); }

  @Get('realty/capabilities')
  @RequireProductAccess('realty', 'realty.capabilities.read')
  realty() { return this.client.capabilities('realty'); }
}
