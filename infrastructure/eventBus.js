'use strict';

const amqp = require('amqplib');

const EXCHANGE = 'paylink.events';

function createEventBus(url) {
    let connection;
    let channel;

    async function connect() {
        if (channel) return channel;
        connection = await amqp.connect(url);
        channel = await connection.createChannel();
        await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
        connection.on('close', () => {
            connection = null;
            channel = null;
        });
        connection.on('error', error => {
            console.error('RabbitMQ connection error:', error.message);
        });
        return channel;
    }

    async function publish(eventName, payload) {
        const activeChannel = await connect();
        activeChannel.publish(
            EXCHANGE,
            eventName,
            Buffer.from(JSON.stringify({
                eventId: require('crypto').randomUUID(),
                eventName,
                occurredAt: new Date().toISOString(),
                payload
            })),
            { persistent: true, contentType: 'application/json' }
        );
    }

    async function subscribe(eventName, queueName, handler) {
        const activeChannel = await connect();
        await activeChannel.assertQueue(queueName, { durable: true });
        await activeChannel.bindQueue(queueName, EXCHANGE, eventName);
        await activeChannel.consume(queueName, async message => {
            if (!message) return;
            try {
                const event = JSON.parse(message.content.toString());
                await handler(event.payload, event);
                activeChannel.ack(message);
            } catch (error) {
                console.error(`Event ${eventName} processing failed:`, error.message);
                activeChannel.nack(message, false, false);
            }
        });
    }

    async function close() {
        if (channel) await channel.close();
        if (connection) await connection.close();
        channel = null;
        connection = null;
    }

    return { connect, publish, subscribe, close };
}

module.exports = createEventBus;
