import { connect, ChannelModel, ConfirmChannel, ConsumeMessage, Options } from 'amqplib';
import { log, required } from './runtime';

export async function openBroker(): Promise<{ connection: ChannelModel; channel: ConfirmChannel }> {
  const connection = await connect({
    hostname: required('RABBITMQ_HOST'), port: Number(process.env.RABBITMQ_PORT ?? 5672),
    username: required('RABBITMQ_USER'), password: required('RABBITMQ_PASSWORD'),
    vhost: 'maestro', heartbeat: 10,
  }, { timeout: 5000 });
  // Let the supervisor restart after connection loss, including during blocked publishes.
  connection.on('error', () => log('error', 'broker_connection_error'));
  connection.on('close', () => { log('error', 'broker_disconnected'); process.exit(1); });
  const channel = await connection.createConfirmChannel();
  channel.on('error', () => log('error', 'broker_channel_error'));
  channel.on('close', () => { log('error', 'broker_channel_closed'); process.exit(1); });
  return { connection, channel };
}
export async function confirmedPublish(
  channel: ConfirmChannel, exchange: string, routingKey: string,
  content: Buffer, properties: Options.Publish,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let returned = false;
    const onReturn = (message: ConsumeMessage) => {
      if (message.properties.messageId === properties.messageId) returned = true;
    };
    const timer = setTimeout(() => {
      channel.off('return', onReturn);
      reject(new Error('Publisher confirm timed out'));
    }, 10000);
    channel.on('return', onReturn);
    channel.publish(exchange, routingKey, content, { ...properties, persistent: true, mandatory: true }, (error: unknown) => {
      clearTimeout(timer);
      channel.off('return', onReturn);
      if (error || returned) reject(new Error('Publish was not confirmed or routed'));
      else resolve();
    });
  });
}
