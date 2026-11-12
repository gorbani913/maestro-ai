import { z } from 'zod';

export const SYNTHETIC_EVENT_TYPE = 'maestro.synthetic.requested.v1';
export const SYNTHETIC_TENANT_ID = '00000000-0000-4000-8000-000000000001';

// This tenant context describes a fixture; it is never proof of identity.
export const syntheticEventSchema = z.strictObject({
  eventId: z.uuid(),
  eventType: z.literal(SYNTHETIC_EVENT_TYPE),
  eventVersion: z.literal(1),
  occurredAt: z.iso.datetime({ offset: true }),
  correlationId: z.uuid(),
  tenant: z.strictObject({
    tenantId: z.literal(SYNTHETIC_TENANT_ID),
    contextSource: z.literal('synthetic-fixture'),
  }),
  producer: z.literal('mortgage-core'),
  data: z.strictObject({
    synthetic: z.literal(true),
    label: z.literal('foundation-smoke'),
  }),
});
export type SyntheticEventV1 = z.infer<typeof syntheticEventSchema>;

export * from './products';
export * from './realty-events';
