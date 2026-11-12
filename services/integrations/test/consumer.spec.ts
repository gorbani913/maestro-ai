import { randomUUID } from 'node:crypto';
import { ConsumeMessage } from 'amqplib';
import { SYNTHETIC_TENANT_ID, SYNTHETIC_EVENT_TYPE } from '@maestro/contracts';
import { consumeSynthetic } from '../src/consumer';

function fixture(): ConsumeMessage {
  const event = { eventId: randomUUID(), eventType: SYNTHETIC_EVENT_TYPE, eventVersion: 1,
    occurredAt: new Date().toISOString(), correlationId: randomUUID(), producer: 'mortgage-core',
    tenant: { tenantId: SYNTHETIC_TENANT_ID, contextSource: 'synthetic-fixture' },
    data: { synthetic: true, label: 'foundation-smoke' } };
  return { content: Buffer.from(JSON.stringify(event)), properties: {
    messageId: event.eventId, correlationId: event.correlationId, type: event.eventType,
    contentType: 'application/json', headers: {},
  }, fields: {} } as ConsumeMessage;
}
describe('durable event processing', () => {
  const setup = () => ({ record: jest.fn().mockResolvedValue(true), publish: jest.fn().mockResolvedValue(undefined), ack: jest.fn() });
  it('acknowledges only after persistence', async () => {
    const deps = setup();
    await consumeSynthetic(fixture(), deps);
    expect(deps.record.mock.invocationCallOrder[0]).toBeLessThan(deps.ack.mock.invocationCallOrder[0]);
    expect(deps.publish).not.toHaveBeenCalled();
  });
  it('acknowledges a persisted duplicate without another side effect', async () => {
    const deps = setup(); deps.record.mockResolvedValue(false);
    await consumeSynthetic(fixture(), deps);
    expect(deps.ack).toHaveBeenCalledTimes(1);
    expect(deps.publish).not.toHaveBeenCalled();
  });
  it.each([[0, 'maestro.retry'], [1, 'maestro.retry'], [2, 'maestro.dead-letter'], ['invalid', 'maestro.dead-letter']])(
    'bounds delivery attempt %s', async (attempt, exchange) => {
      const deps = setup(); deps.record.mockRejectedValue(new Error('synthetic db outage'));
      const message = fixture(); message.properties.headers!['x-retry-count'] = attempt;
      await consumeSynthetic(message, deps);
      expect(deps.publish).toHaveBeenCalledWith(exchange, message.content, expect.anything());
      expect(deps.publish.mock.invocationCallOrder[0]).toBeLessThan(deps.ack.mock.invocationCallOrder[0]);
    },
  );
  it('dead letters invalid contracts and mismatched metadata without touching the DB', async () => {
    for (const mutate of [
      (m: ConsumeMessage) => { m.content = Buffer.from('{}'); },
      (m: ConsumeMessage) => { m.properties.correlationId = randomUUID(); },
    ]) {
      const message = fixture(); mutate(message); const deps = setup();
      await consumeSynthetic(message, deps);
      expect(deps.record).not.toHaveBeenCalled();
      expect(deps.publish).toHaveBeenCalledWith('maestro.dead-letter', message.content, expect.anything());
      expect(deps.ack).toHaveBeenCalledTimes(1);
    }
  });
  it('does not acknowledge if durable handoff fails', async () => {
    const deps = setup(); deps.record.mockRejectedValue(new Error('synthetic db outage'));
    deps.publish.mockRejectedValue(new Error('synthetic broker outage'));
    await expect(consumeSynthetic(fixture(), deps)).rejects.toThrow();
    expect(deps.ack).not.toHaveBeenCalled();
  });
});
