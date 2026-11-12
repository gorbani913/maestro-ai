import { Controller, Get, Injectable, Module, OnModuleDestroy, OnModuleInit, Param, BadRequestException, NotFoundException, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ConfirmChannel, ChannelModel } from 'amqplib';
import { SyntheticEventV1, SYNTHETIC_EVENT_TYPE, SYNTHETIC_TENANT_ID } from '@maestro/contracts';
import { z } from 'zod';
import { createPool, log, ServiceTokenGuard } from './runtime';
import { openBroker, confirmedPublish } from './broker';
import { consumeSynthetic } from './consumer';

@Injectable()
export class IntegrationsService implements OnModuleInit, OnModuleDestroy {
  private readonly pool = createPool();
  private connection?: ChannelModel;
  private channel?: ConfirmChannel;
  private consumerTag?: string;
  async onModuleInit() {
    // Foundation-only schema. Introduce explicit versioned migrations before business data.
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS synthetic_event_receipts (
        consumer_name text NOT NULL,
        tenant_id uuid NOT NULL,
        event_id uuid NOT NULL,
        correlation_id uuid NOT NULL,
        consumed_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (consumer_name, tenant_id, event_id)
      )
    `);
    const broker = await openBroker();
    this.connection = broker.connection;
    this.channel = broker.channel;
    await this.channel.prefetch(1);
    const { consumerTag } = await this.channel.consume('integrations.synthetic.v1', (message) => {
      if (!message) { log('error', 'consumer_cancelled'); process.exit(1); }
      const channel = this.channel!;
      void consumeSynthetic(message, {
        record: (event) => this.record(event),
        publish: (exchange, content, properties) => confirmedPublish(channel, exchange, SYNTHETIC_EVENT_TYPE, content, properties),
        ack: () => channel.ack(message),
      }).catch(() => {
        // Leave the delivery unacknowledged. The supervisor restarts and RabbitMQ redelivers.
        log('error', 'consumer_handoff_failed');
        process.exit(1);
      });
    }, { noAck: false });
    this.consumerTag = consumerTag;
  }
  async record(event: SyntheticEventV1): Promise<boolean> {
    // One atomic statement stores the receipt and the entire synthetic side effect.
    // Future effects must share a transaction with the inbox record.
    const result = await this.pool.query(
      `INSERT INTO synthetic_event_receipts (consumer_name, tenant_id, event_id, correlation_id)
       VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING event_id`,
      ['integrations.synthetic.v1', event.tenant.tenantId, event.eventId, event.correlationId],
    );
    return result.rowCount === 1;
  }
  async onModuleDestroy() {
    this.channel?.removeAllListeners('close');
    this.connection?.removeAllListeners('close');
    if (this.consumerTag) await this.channel?.cancel(this.consumerTag);
    await this.channel?.close();
    await this.connection?.close();
    await this.pool.end();
  }
  async health() {
    try {
      await this.pool.query('SELECT 1');
      if (!this.channel || !this.consumerTag) throw new Error('Consumer unavailable');
      return { status: 'ok', service: 'integrations', database: 'ok', messaging: 'ok' };
    } catch { throw new ServiceUnavailableException(); }
  }
  async receipt(eventId: string) {
    if (!z.uuid().safeParse(eventId).success) throw new BadRequestException();
    const result = await this.pool.query(
      `SELECT event_id AS "eventId", correlation_id AS "correlationId", consumed_at AS "consumedAt"
       FROM synthetic_event_receipts WHERE consumer_name = $1 AND tenant_id = $2 AND event_id = $3`,
      ['integrations.synthetic.v1', SYNTHETIC_TENANT_ID, eventId],
    );
    if (!result.rowCount) throw new NotFoundException();
    return { ...result.rows[0], receiptCount: result.rowCount };
  }
}
@Controller()
export class IntegrationsController {
  constructor(private readonly service: IntegrationsService) {}
  @Get('health') health() { return this.service.health(); }
  @Get('api/v1/internal/synthetic-events/:eventId')
  @UseGuards(ServiceTokenGuard)
  receipt(@Param('eventId') eventId: string) { return this.service.receipt(eventId); }
}
@Module({ controllers: [IntegrationsController], providers: [IntegrationsService, ServiceTokenGuard] })
export class AppModule {}
