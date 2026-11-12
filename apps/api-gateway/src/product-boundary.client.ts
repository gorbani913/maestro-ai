import { BadGatewayException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ProductId, ProductBoundaryCapabilities, productBoundaryCapabilitiesSchema } from '@maestro/contracts';
import { correlationId, log, required } from './runtime';

const destinations = {
  mortgage: { urlEnv: 'MORTGAGE_CORE_URL', tokenEnv: 'MORTGAGE_SERVICE_TOKEN', service: 'mortgage-core' },
  realty: { urlEnv: 'REALTY_CORE_URL', tokenEnv: 'REALTY_SERVICE_TOKEN', service: 'realty-core' },
} as const;

@Injectable()
export class ProductBoundaryClient {
  async capabilities(product: ProductId): Promise<ProductBoundaryCapabilities> {
    const destination = destinations[product];
    let url: URL;
    let token: string;
    try {
      const origin = new URL(required(destination.urlEnv));
      if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password ||
          origin.pathname !== '/' || origin.search || origin.hash) throw new Error('Invalid service origin');
      url = new URL('/api/v1/internal/capabilities', origin);
      token = required(destination.tokenEnv);
      if (token.length < 32) throw new Error('Invalid service credential');
    } catch { throw new ServiceUnavailableException(); }
    try {
      const response = await fetch(url, {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(3000),
        headers: { authorization: 'Bearer ' + token, 'x-correlation-id': correlationId(), accept: 'application/json' },
      });
      if (!response.ok) throw new Error('Upstream unavailable');
      const capabilities = productBoundaryCapabilitiesSchema.parse(await response.json());
      if (capabilities.product !== product || capabilities.service !== destination.service) throw new Error('Boundary mismatch');
      return capabilities;
    } catch {
      log('warn', 'product_boundary_unavailable', { product });
      throw new BadGatewayException();
    }
  }
}
