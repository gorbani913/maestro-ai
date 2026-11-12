import { ConsumeMessage } from 'amqplib';
import { SyntheticEventV1, syntheticEventSchema, SYNTHETIC_EVENT_TYPE } from '@maestro/contracts';
import { log } from './runtime';

export const MAX_DELIVERIES = 3;
type Dependencies = {
  record: (event: SyntheticEventV1) => Promise<boolean>;
  publish: (exchange: string, content: Buffer, properties: ConsumeMessage['properties']) => Promise<void>;
  ack: () => void;
};
export async function consumeSynthetic(message: ConsumeMessage, deps: Dependencies): Promise<void> {
  let event: SyntheticEventV1;
  try {
    event = syntheticEventSchema.parse(JSON.parse(message.content.toString('utf8')));
    if (message.properties.correlationId !== event.correlationId ||
        message.properties.messageId !== event.eventId ||
        message.properties.type !== SYNTHETIC_EVENT_TYPE ||
        message.properties.contentType !== 'application/json') throw new Error('Envelope mismatch');
  } catch {
    await deps.publish('maestro.dead-letter', message.content, {
      ...message.properties, headers: { ...message.properties.headers, 'x-failure-code': 'invalid-contract' },
    });
    log('warn', 'synthetic_event_dead_lettered', { reason: 'invalid-contract' });
    deps.ack();
    return;
  }
  try {
    const inserted = await deps.record(event);
    log('info', inserted ? 'synthetic_event_consumed' : 'synthetic_event_duplicate', {
      eventId: event.eventId, tenantId: event.tenant.tenantId, correlationId: event.correlationId,
    });
  } catch {
    const rawAttempt = message.properties.headers?.['x-retry-count'] ?? 0;
    // Corrupt retry metadata cannot reset the retry budget.
    const attempt = Number.isSafeInteger(rawAttempt) && Number(rawAttempt) >= 0 ? Number(rawAttempt) : MAX_DELIVERIES;
    const exhausted = attempt >= MAX_DELIVERIES - 1;
    await deps.publish(exhausted ? 'maestro.dead-letter' : 'maestro.retry', message.content, {
      ...message.properties,
      headers: { ...message.properties.headers, 'x-retry-count': attempt + 1, 'x-failure-code': 'processing-failed' },
    });
    log('warn', exhausted ? 'synthetic_event_dead_lettered' : 'synthetic_event_retry_scheduled', {
      eventId: event.eventId, correlationId: event.correlationId, attempt: attempt + 1,
    });
  }
  // Both the durable DB commit and any retry/DLQ handoff precede this acknowledgement.
  deps.ack();
}
