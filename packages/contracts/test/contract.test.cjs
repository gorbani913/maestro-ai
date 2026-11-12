const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { syntheticEventSchema, SYNTHETIC_TENANT_ID, SYNTHETIC_EVENT_TYPE } = require('../dist');
const valid = () => ({
  eventId: randomUUID(), eventType: SYNTHETIC_EVENT_TYPE, eventVersion: 1,
  occurredAt: new Date().toISOString(), correlationId: randomUUID(),
  producer: 'mortgage-core',
  tenant: { tenantId: SYNTHETIC_TENANT_ID, contextSource: 'synthetic-fixture' },
  data: { synthetic: true, label: 'foundation-smoke' },
});
test('accepts the versioned synthetic fixture', () => assert.ok(syntheticEventSchema.safeParse(valid()).success));
test('rejects incompatible versions, arbitrary tenants, and undeclared data', () => {
  for (const event of [
    { ...valid(), eventVersion: 2 },
    { ...valid(), tenant: { tenantId: randomUUID(), contextSource: 'synthetic-fixture' } },
    { ...valid(), data: { synthetic: true, label: 'foundation-smoke', borrowerName: 'Synthetic Person' } },
    { ...valid(), correlationId: 'untrusted-log-input' },
  ]) assert.equal(syntheticEventSchema.safeParse(event).success, false);
});
