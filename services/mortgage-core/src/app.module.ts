import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, Injectable, Module, OnModuleDestroy, OnModuleInit, Post, ServiceUnavailableException, UseGuards, BadRequestException } from '@nestjs/common';
import { ConfirmChannel, ChannelModel } from 'amqplib';
import { SYNTHETIC_EVENT_TYPE, SYNTHETIC_TENANT_ID, syntheticEventSchema } from '@maestro/contracts';
import { z } from 'zod';
import { openBroker, confirmedPublish } from './broker';
import { correlationId, createPool, log, ServiceTokenGuard } from './runtime';

const requestSchema = z.strictObject({ eventId: z.uuid().optional() });
@Injectable()
export class MortgageService implements OnModuleInit, OnModuleDestroy {
  private readonly pool = createPool();
  private connection?: ChannelModel;
  private channel?: ConfirmChannel;
  async onModuleInit() {
    await this.pool.query('SELECT 1');
    const broker = await openBroker();
    this.connection = broker.connection;
    this.channel = broker.channel;
  }
  async onModuleDestroy() {
    this.channel?.removeAllListeners('close');
    this.connection?.removeAllListeners('close');
    await this.channel?.close();
    await this.connection?.close();
    await this.pool.end();
  }
  async health() {
    try {
      await this.pool.query('SELECT 1');
      if (!this.channel) throw new Error('Broker unavailable');
      return { status: 'ok', service: 'mortgage-core', database: 'ok', messaging: 'ok' };
    } catch { throw new ServiceUnavailableException(); }
  }
  async publish(body: unknown) {
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const event = syntheticEventSchema.parse({
      eventId: parsed.data.eventId ?? randomUUID(), eventType: SYNTHETIC_EVENT_TYPE, eventVersion: 1,
      occurredAt: new Date().toISOString(), correlationId: correlationId(), producer: 'mortgage-core',
      tenant: { tenantId: SYNTHETIC_TENANT_ID, contextSource: 'synthetic-fixture' },
      data: { synthetic: true, label: 'foundation-smoke' },
    });
    if (!this.channel) throw new ServiceUnavailableException();
    try {
      await confirmedPublish(this.channel, 'maestro.events', event.eventType, Buffer.from(JSON.stringify(event)), {
        messageId: event.eventId, correlationId: event.correlationId,
        contentType: 'application/json', type: event.eventType, headers: {},
      });
    } catch { throw new ServiceUnavailableException(); }
    log('info', 'synthetic_event_published', { eventId: event.eventId, correlationId: event.correlationId });
    return { eventId: event.eventId, correlationId: event.correlationId, status: 'published' };
  }
}
@Controller()
export class MortgageController {
  constructor(private readonly service: MortgageService) {}
  @Get('health') health() { return this.service.health(); }
  @Get('api/v1/internal/capabilities')
  @UseGuards(ServiceTokenGuard)
  capabilities() { return { product: 'mortgage', service: 'mortgage-core', customerDataEnabled: false }; }
  @Post('api/v1/internal/synthetic-events')
  @UseGuards(ServiceTokenGuard)
  publish(@Body() body: unknown) { return this.service.publish(body); }
}
@Module({ controllers: [MortgageController], providers: [MortgageService, ServiceTokenGuard] })
export class AppModule {}
