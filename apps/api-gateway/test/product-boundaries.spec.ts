import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PRODUCT_CATALOG, ProductPermission, TrustedAccessContext, OfferingId } from '@maestro/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TrustedIdentityResolver } from '../src/product-access';
import { ProductBoundaryClient } from '../src/product-boundary.client';
import { correlation, SafeExceptionFilter } from '../src/runtime';

// These fixtures are injected into the resolver inside tests, never selected by request headers.
function identity(offering: OfferingId, permissions: ProductPermission[]): TrustedAccessContext {
  const tenantId = '00000000-0000-4000-8000-000000000001';
  return {
    subjectId: '00000000-0000-4000-8000-000000000002', tenantId, membershipStatus: 'active',
    entitlements: { contractVersion: 1, tenantId, revision: 1,
      products: [...PRODUCT_CATALOG[offering].products], validUntil: '2999-01-01T00:00:00Z' },
    permissions,
  };
}

describe('product authorization and gateway boundaries', () => {
  let app: INestApplication;
  const resolver = { resolve: jest.fn() };
  const client = { capabilities: jest.fn() };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TrustedIdentityResolver).useValue(resolver)
      .overrideProvider(ProductBoundaryClient).useValue(client).compile();
    app = module.createNestApplication();
    app.use(correlation);
    app.useGlobalFilters(new SafeExceptionFilter());
    await app.init();
  });
  beforeEach(() => {
    resolver.resolve.mockReset().mockResolvedValue(undefined);
    client.capabilities.mockReset().mockImplementation(async product => ({
      product, service: product + '-core', customerDataEnabled: false,
    }));
  });
  afterAll(async () => { await app.close(); });

  it('default production resolver never derives identity from client claims', async () => {
    expect(await new TrustedIdentityResolver().resolve({} as never)).toBeUndefined();
    await request(app.getHttpServer()).get('/api/v1/mortgage/capabilities')
      .set('authorization', 'Bearer synthetic-unverified')
      .set('x-tenant-id', '00000000-0000-4000-8000-000000000001')
      .set('x-products', 'mortgage,realty').set('x-role', 'admin').expect(401);
    expect(client.capabilities).not.toHaveBeenCalled();
  });

  it.each([
    ['mortgage', 'mortgage', 200], ['mortgage', 'realty', 403],
    ['realty', 'realty', 200], ['realty', 'mortgage', 403],
    ['complete', 'mortgage', 200], ['complete', 'realty', 200],
  ] as const)('%s entitlement requesting %s gets %s', async (offering, product, status) => {
    resolver.resolve.mockResolvedValue(identity(offering, ['mortgage.capabilities.read', 'realty.capabilities.read']));
    const response = await request(app.getHttpServer()).get('/api/v1/' + product + '/capabilities')
      .set('x-products', 'complete').set('x-tenant-id', 'untrusted-tenant').expect(status);
    if (status === 200) {
      expect(response.body).toEqual({ product, service: product + '-core', customerDataEnabled: false });
      expect(client.capabilities).toHaveBeenCalledWith(product);
    } else expect(client.capabilities).not.toHaveBeenCalled();
  });

  it('Complete still requires permission for the requested product', async () => {
    resolver.resolve.mockResolvedValue(identity('complete', ['realty.capabilities.read']));
    await request(app.getHttpServer()).get('/api/v1/mortgage/capabilities').expect(403);
    expect(client.capabilities).not.toHaveBeenCalled();
  });
  it('rejects an entitlement snapshot belonging to another tenant', async () => {
    const fixture = identity('complete', ['realty.capabilities.read']);
    fixture.entitlements.tenantId = '00000000-0000-4000-8000-000000000003';
    resolver.resolve.mockResolvedValue(fixture);
    await request(app.getHttpServer()).get('/api/v1/realty/capabilities').expect(403);
    expect(client.capabilities).not.toHaveBeenCalled();
  });
  it('exposes no mortgage financial resources or arbitrary proxy through Realty paths', async () => {
    resolver.resolve.mockResolvedValue(identity('complete', ['mortgage.borrowers.read', 'realty.capabilities.read']));
    for (const path of ['borrowers', 'loans', 'financials', 'internal/synthetic-events', 'mortgage/borrowers']) {
      const response = await request(app.getHttpServer()).get('/api/v1/realty/' + path).expect(404);
      expect(response.text).not.toContain('borrowerIncome');
    }
    expect(client.capabilities).not.toHaveBeenCalled();
  });
  it('preserves existing health and version metadata contracts', async () => {
    await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok', service: 'api-gateway' });
    await request(app.getHttpServer()).get('/api/v1').expect(200, {
      service: 'maestro-ai', apiVersion: 1, status: 'foundation', tenantRoutesEnabled: false,
    });
  });
});
