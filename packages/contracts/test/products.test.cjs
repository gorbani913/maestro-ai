const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const {
  PRODUCT_CATALOG, evaluateProductAccess, evaluateCollaborationAccess,
  realtyMilestoneEventSchema, REALTY_MILESTONE_EVENT_TYPE, collaborationGrantSchema,
} = require('../dist');

const now = new Date('2030-01-01T00:00:00Z');
const tenantId = randomUUID();
const subjectId = randomUUID();
function context(offering, permissions = []) {
  return {
    tenantId, subjectId, membershipStatus: 'active',
    entitlements: { contractVersion: 1, tenantId, revision: 1,
      products: [...PRODUCT_CATALOG[offering].products], validUntil: '2030-02-01T00:00:00Z' },
    permissions,
  };
}
for (const [offering, product, allowed] of [
  ['mortgage', 'mortgage', true], ['mortgage', 'realty', false],
  ['realty', 'realty', true], ['realty', 'mortgage', false],
  ['complete', 'mortgage', true], ['complete', 'realty', true],
]) {
  test(offering + ' offering isolates ' + product + ' access', () => {
    const permission = product + '.capabilities.read';
    assert.equal(evaluateProductAccess(context(offering, [permission]), { tenantId, product, permission }, now).allowed, allowed);
  });
}
test('complete is an offering, never a third product', () => {
  assert.deepEqual(PRODUCT_CATALOG.complete.products, ['mortgage', 'realty']);
});
test('entitlement alone never supplies a role permission', () => {
  assert.deepEqual(evaluateProductAccess(context('complete'), {
    tenantId, product: 'mortgage', permission: 'mortgage.borrowers.read',
  }, now), { allowed: false, reason: 'permission-denied' });
});
test('a mortgage permission cannot overcome a Realty-only entitlement', () => {
  assert.equal(evaluateProductAccess(context('realty', ['mortgage.borrowers.read']), {
    tenantId, product: 'mortgage', permission: 'mortgage.borrowers.read',
  }, now).allowed, false);
});
test('a Realty permission cannot authorize mortgage data through a Realty boundary', () => {
  assert.equal(evaluateProductAccess(context('complete', ['mortgage.borrowers.read']), {
    tenantId, product: 'realty', permission: 'mortgage.borrowers.read',
  }, now).allowed, false);
});
for (const [label, mutate] of [
  ['missing identity', () => undefined],
  ['suspended membership', ctx => ({ ...ctx, membershipStatus: 'suspended' })],
  ['foreign identity tenant', ctx => ({ ...ctx, tenantId: randomUUID() })],
  ['foreign entitlement tenant', ctx => ({ ...ctx, entitlements: { ...ctx.entitlements, tenantId: randomUUID() } })],
  ['expired entitlements', ctx => ({ ...ctx, entitlements: { ...ctx.entitlements, validUntil: now.toISOString() } })],
  ['client-injected entitlement field', ctx => ({ ...ctx, products: ['mortgage', 'realty'] })],
]) {
  test('fails closed for ' + label, () => {
    assert.equal(evaluateProductAccess(mutate(context('complete', ['realty.listings.read'])), {
      tenantId, product: 'realty', permission: 'realty.listings.read',
    }, now).allowed, false);
  });
}

const resourceId = randomUUID();
const requirement = { tenantId, sourceProduct: 'mortgage', targetProduct: 'realty', resourceId, scope: 'referral.summary.read' };
const grant = () => ({
  contractVersion: 1, grantId: randomUUID(), tenantId, sourceProduct: 'mortgage', targetProduct: 'realty',
  recipientSubjectId: subjectId, resourceId, scope: 'referral.summary.read',
  dataClassification: 'referral-summary', validUntil: '2030-02-01T00:00:00Z', revoked: false,
});
test('Complete does not automatically authorize cross-product collaboration', () => {
  assert.equal(evaluateCollaborationAccess(context('complete', ['realty.referrals.read']), undefined, requirement, now).allowed, false);
});
test('explicit same-tenant recipient/resource/scope grant allows only referral summary', () => {
  assert.equal(evaluateCollaborationAccess(context('complete', ['realty.referrals.read']), grant(), requirement, now).allowed, true);
});
for (const [label, update] of [
  ['revoked', { revoked: true }], ['expired', { validUntil: now.toISOString() }],
  ['foreign tenant', { tenantId: randomUUID() }], ['foreign recipient', { recipientSubjectId: randomUUID() }],
  ['different resource', { resourceId: randomUUID() }], ['wrong direction', { sourceProduct: 'realty', targetProduct: 'mortgage' }],
]) {
  test('rejects ' + label + ' collaboration grant', () => {
    assert.equal(evaluateCollaborationAccess(context('complete', ['realty.referrals.read']), { ...grant(), ...update }, requirement, now).allowed, false);
  });
}
test('collaboration cannot grant borrower financial scope', () => {
  assert.equal(collaborationGrantSchema.safeParse({ ...grant(), scope: 'mortgage.borrowers.read' }).success, false);
  assert.equal(evaluateCollaborationAccess(context('complete', ['realty.referrals.read']), grant(), {
    ...requirement, scope: 'mortgage.borrowers.read',
  }, now).allowed, false);
});
test('collaboration still requires product entitlement and recipient permission', () => {
  assert.equal(evaluateCollaborationAccess(context('realty', ['realty.referrals.read']), grant(), requirement, now).allowed, false);
  assert.equal(evaluateCollaborationAccess(context('complete'), grant(), requirement, now).allowed, false);
});

function realtyEvent() {
  return {
    eventId: randomUUID(), eventType: REALTY_MILESTONE_EVENT_TYPE, eventVersion: 1,
    occurredAt: now.toISOString(), correlationId: randomUUID(), producer: 'realty-core', product: 'realty',
    tenant: { tenantId }, dataClassification: 'realty-operational',
    data: { transactionId: randomUUID(), milestone: 'escrow-opened' },
  };
}
test('accepts a synthetic future Realty milestone fixture', () => {
  assert.equal(realtyMilestoneEventSchema.safeParse(realtyEvent()).success, true);
});
test('Realty events reject mortgage financial fields and wrong product/version', () => {
  const event = realtyEvent();
  for (const invalid of [
    { ...event, data: { ...event.data, borrowerIncome: 123456 } },
    { ...event, product: 'mortgage' }, { ...event, producer: 'mortgage-core' },
    { ...event, eventVersion: 2 }, { ...event, correlationId: 'unsafe' },
  ]) assert.equal(realtyMilestoneEventSchema.safeParse(invalid).success, false);
});
