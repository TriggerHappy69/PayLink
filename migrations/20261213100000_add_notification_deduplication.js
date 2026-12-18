'use strict';

exports.up = async function (knex) {
    // One record per payment, channel and notification event.
    // This makes duplicate callback handling safe under concurrent requests.
    await knex.raw(`
        IF NOT EXISTS (
            SELECT 1
            FROM sys.indexes
            WHERE name = N'UX_notifications_payment_channel_template'
              AND object_id = OBJECT_ID(N'dbo.notifications')
        )
        BEGIN
            CREATE UNIQUE INDEX UX_notifications_payment_channel_template
            ON dbo.notifications (payment_id, channel, template_code);
        END;
    `);
};

exports.down = async function (knex) {
    await knex.raw(`
        IF EXISTS (
            SELECT 1
            FROM sys.indexes
            WHERE name = N'UX_notifications_payment_channel_template'
              AND object_id = OBJECT_ID(N'dbo.notifications')
        )
        BEGIN
            DROP INDEX UX_notifications_payment_channel_template
            ON dbo.notifications;
        END;
    `);
};
