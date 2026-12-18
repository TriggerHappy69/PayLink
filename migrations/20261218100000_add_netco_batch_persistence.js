'use strict';

exports.up = async function (knex) {
    await knex.raw(`
        IF OBJECT_ID(N'dbo.netco_batches', N'U') IS NULL
        BEGIN
            CREATE TABLE dbo.netco_batches (
                id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_netco_batches PRIMARY KEY DEFAULT NEWID(),
                batch_reference NVARCHAR(120) NOT NULL,
                status NVARCHAR(20) NOT NULL,
                payment_count INT NOT NULL,
                provider_status NVARCHAR(40) NULL,
                error_message NVARCHAR(1000) NULL,
                created_at DATETIME2(3) NOT NULL CONSTRAINT DF_netco_batches_created_at DEFAULT SYSUTCDATETIME(),
                submitted_at DATETIME2(3) NULL,
                processed_at DATETIME2(3) NULL,
                updated_at DATETIME2(3) NOT NULL CONSTRAINT DF_netco_batches_updated_at DEFAULT SYSUTCDATETIME(),
                CONSTRAINT UQ_netco_batches_reference UNIQUE (batch_reference),
                CONSTRAINT CK_netco_batches_status CHECK (status IN ('UPLOADING','SUBMITTED','PROCESSING','COMPLETED','UNKNOWN','FAILED')),
                CONSTRAINT CK_netco_batches_payment_count CHECK (payment_count > 0)
            );
        END;

        IF OBJECT_ID(N'dbo.netco_batch_payments', N'U') IS NULL
        BEGIN
            CREATE TABLE dbo.netco_batch_payments (
                id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_netco_batch_payments PRIMARY KEY DEFAULT NEWID(),
                batch_id UNIQUEIDENTIFIER NOT NULL,
                payment_id UNIQUEIDENTIFIER NOT NULL,
                payment_reference NVARCHAR(100) NOT NULL,
                created_at DATETIME2(3) NOT NULL CONSTRAINT DF_netco_batch_payments_created_at DEFAULT SYSUTCDATETIME(),
                CONSTRAINT FK_netco_batch_payments_batch FOREIGN KEY (batch_id) REFERENCES dbo.netco_batches(id),
                CONSTRAINT FK_netco_batch_payments_payment FOREIGN KEY (payment_id) REFERENCES dbo.payments(id),
                CONSTRAINT UQ_netco_batch_payments_batch_payment UNIQUE (batch_id, payment_id)
            );
            CREATE INDEX IX_netco_batch_payments_reference ON dbo.netco_batch_payments(payment_reference);
        END;
    `);
};

exports.down = async function (knex) {
    await knex.raw(`
        IF OBJECT_ID(N'dbo.netco_batch_payments', N'U') IS NOT NULL DROP TABLE dbo.netco_batch_payments;
        IF OBJECT_ID(N'dbo.netco_batches', N'U') IS NOT NULL DROP TABLE dbo.netco_batches;
    `);
};