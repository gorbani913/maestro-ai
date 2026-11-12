import { z } from 'zod';

export const REALTY_MILESTONE_EVENT_TYPE = 'maestro.realty.transaction.milestone-recorded.v1';
// Contract only: no producer, subscriber, or real transaction exists in this milestone.
export const realtyMilestoneEventSchema = z.strictObject({
  eventId: z.uuid(),
  eventType: z.literal(REALTY_MILESTONE_EVENT_TYPE),
  eventVersion: z.literal(1),
  occurredAt: z.iso.datetime({ offset: true }),
  correlationId: z.uuid(),
  producer: z.literal('realty-core'),
  product: z.literal('realty'),
  tenant: z.strictObject({ tenantId: z.uuid() }),
  dataClassification: z.literal('realty-operational'),
  data: z.strictObject({
    transactionId: z.uuid(),
    milestone: z.enum(['opened', 'inspection-completed', 'escrow-opened', 'closed']),
  }),
});
export type RealtyMilestoneRecordedV1 = z.infer<typeof realtyMilestoneEventSchema>;
