import { BadGatewayException, ServiceUnavailableException } from '@nestjs/common';
import { ProductBoundaryClient } from '../src/product-boundary.client';

describe('fixed service-to-service boundary client', () => {
  const client = new ProductBoundaryClient();
  const originalFetch = global.fetch;
  const originalEnv = { ...process.env };
  const fetchMock = jest.fn();
  beforeEach(() => {
    global.fetch = fetchMock;
    fetchMock.mockReset();
    process.env.MORTGAGE_CORE_URL = 'http://mortgage-core:3000';
    process.env.REALTY_CORE_URL = 'http://realty-core:3000';
    process.env.MORTGAGE_SERVICE_TOKEN = 'm'.repeat(48);
    process.env.REALTY_SERVICE_TOKEN = 'r'.repeat(48);
  });
  afterAll(() => { global.fetch = originalFetch; process.env = originalEnv; });
  it.each(['mortgage', 'realty'] as const)('uses only the %s destination credential and fixed path', async product => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ product, service: product + '-core', customerDataEnabled: false })));
    await client.capabilities(product);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url.toString()).toBe('http://' + product + '-core:3000/api/v1/internal/capabilities');
    expect(options.headers.authorization).toBe('Bearer ' + (product === 'mortgage' ? 'm' : 'r').repeat(48));
    expect(options.headers['x-correlation-id']).toMatch(/^[a-f0-9-]{36}$/);
    expect(options.redirect).toBe('error');
  });
  it('rejects an upstream response from the other product', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ product: 'mortgage', service: 'mortgage-core', customerDataEnabled: false })));
    await expect(client.capabilities('realty')).rejects.toBeInstanceOf(BadGatewayException);
  });
  it('rejects undeclared mortgage information in a Realty response', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      product: 'realty', service: 'realty-core', customerDataEnabled: false, borrowerIncome: 123456,
    })));
    await expect(client.capabilities('realty')).rejects.toBeInstanceOf(BadGatewayException);
  });
  it('fails closed if service credentials are missing', async () => {
    delete process.env.REALTY_SERVICE_TOKEN;
    await expect(client.capabilities('realty')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('does not follow redirects or turn upstream failures into success', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 503 }));
    await expect(client.capabilities('realty')).rejects.toBeInstanceOf(BadGatewayException);
  });
});
