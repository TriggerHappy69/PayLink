
/**
 * Initial PayLink SQL Server schema migration.
 * Generated from paylink_schema.sql.
 * The PayLink database must exist before this migration runs.
 */

const statements = [
  `/* 1. Accounts */
CREATE TABLE dbo.users (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_users PRIMARY KEY DEFAULT NEWID(),
    name NVARCHAR(150) NOT NULL,
    phone NVARCHAR(30) NULL,
    email NVARCHAR(254) NULL,
    user_type NVARCHAR(20) NOT NULL,
    staff_role NVARCHAR(20) NULL,
    terminal_id NVARCHAR(100) NULL,
    verification_level NVARCHAR(20) NULL,
    status NVARCHAR(20) NOT NULL CONSTRAINT DF_users_status DEFAULT N'ACTIVE',
    blocked_until DATETIME2(3) NULL,
    created_at DATETIME2(3) NOT NULL CONSTRAINT DF_users_created_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT UQ_users_phone UNIQUE (phone),
    CONSTRAINT UQ_users_email UNIQUE (email),
    CONSTRAINT CK_users_user_type CHECK (user_type IN (N'CUSTOMER', N'AGENT', N'STAFF')),
    CONSTRAINT CK_users_staff_role CHECK (
        staff_role IS NULL OR
        (user_type = N'STAFF' AND staff_role IN (N'SUPPORT', N'ADMIN', N'AUDITOR'))
    ),
    CONSTRAINT CK_users_terminal CHECK (
        user_type = N'AGENT' OR terminal_id IS NULL
    ),
    CONSTRAINT CK_users_verification CHECK (
        verification_level IS NULL OR verification_level IN (N'BASIC', N'VERIFIED')
    ),
    CONSTRAINT CK_users_status CHECK (status IN (N'ACTIVE', N'BLOCKED'))
);`,

  `CREATE TABLE dbo.wallets (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_wallets PRIMARY KEY DEFAULT NEWID(),
    user_id UNIQUEIDENTIFIER NOT NULL,
    currency CHAR(3) NOT NULL CONSTRAINT DF_wallets_currency DEFAULT 'EGP',
    version INT NOT NULL CONSTRAINT DF_wallets_version DEFAULT 0,

    CONSTRAINT UQ_wallets_user UNIQUE (user_id),
    CONSTRAINT FK_wallets_users FOREIGN KEY (user_id) REFERENCES dbo.users(id),
    CONSTRAINT CK_wallets_version CHECK (version >= 0)
);`,

  `/* 2. Biller catalog and fee configuration */
CREATE TABLE dbo.fee_rules (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_fee_rules PRIMARY KEY DEFAULT NEWID(),
    rule_type NVARCHAR(20) NOT NULL,
    fixed_amount DECIMAL(14,2) NULL,
    percentage DECIMAL(5,2) NULL,
    minimum_fee DECIMAL(14,2) NULL,
    threshold DECIMAL(14,2) NULL,
    low_fee DECIMAL(14,2) NULL,
    high_fee DECIMAL(14,2) NULL,

    CONSTRAINT CK_fee_rules_type CHECK (rule_type IN (N'FIXED', N'PERCENTAGE', N'TIERED')),
    CONSTRAINT CK_fee_rules_nonnegative CHECK (
        (fixed_amount IS NULL OR fixed_amount >= 0) AND
        (percentage IS NULL OR percentage >= 0) AND
        (minimum_fee IS NULL OR minimum_fee >= 0) AND
        (threshold IS NULL OR threshold >= 0) AND
        (low_fee IS NULL OR low_fee >= 0) AND
        (high_fee IS NULL OR high_fee >= 0)
    )
);`,

  `CREATE TABLE dbo.billers (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_billers PRIMARY KEY DEFAULT NEWID(),
    code NVARCHAR(50) NOT NULL,
    name NVARCHAR(150) NOT NULL,
    service_type NVARCHAR(80) NOT NULL,
    adapter_code NVARCHAR(80) NOT NULL,
    active BIT NOT NULL CONSTRAINT DF_billers_active DEFAULT 1,

    CONSTRAINT UQ_billers_code UNIQUE (code)
);`,

  `CREATE TABLE dbo.biller_services (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_biller_services PRIMARY KEY DEFAULT NEWID(),
    biller_id UNIQUEIDENTIFIER NOT NULL,
    fee_rule_id UNIQUEIDENTIFIER NULL,
    name NVARCHAR(150) NOT NULL,
    min_amount DECIMAL(14,2) NOT NULL,
    max_amount DECIMAL(14,2) NOT NULL,
    active BIT NOT NULL CONSTRAINT DF_biller_services_active DEFAULT 1,

    CONSTRAINT FK_biller_services_billers FOREIGN KEY (biller_id) REFERENCES dbo.billers(id),
    CONSTRAINT FK_biller_services_fee_rules FOREIGN KEY (fee_rule_id) REFERENCES dbo.fee_rules(id),
    CONSTRAINT CK_biller_services_amounts CHECK (
        min_amount >= 0 AND max_amount >= min_amount
    )
);`,

  `CREATE TABLE dbo.input_fields (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_input_fields PRIMARY KEY DEFAULT NEWID(),
    service_id UNIQUEIDENTIFIER NOT NULL,
    name NVARCHAR(80) NOT NULL,
    label NVARCHAR(150) NOT NULL,
    validation_regex NVARCHAR(500) NULL,
    required BIT NOT NULL CONSTRAINT DF_input_fields_required DEFAULT 1,

    CONSTRAINT FK_input_fields_services FOREIGN KEY (service_id) REFERENCES dbo.biller_services(id),
    CONSTRAINT UQ_input_fields_service_name UNIQUE (service_id, name)
);`,

  `CREATE TABLE dbo.promotions (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_promotions PRIMARY KEY DEFAULT NEWID(),
    biller_id UNIQUEIDENTIFIER NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,

    CONSTRAINT FK_promotions_billers FOREIGN KEY (biller_id) REFERENCES dbo.billers(id),
    CONSTRAINT CK_promotions_dates CHECK (end_date >= start_date)
);`,

  `/* 3. Payments */
CREATE TABLE dbo.payments (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_payments PRIMARY KEY DEFAULT NEWID(),
    reference NVARCHAR(100) NOT NULL,
    biller_reference NVARCHAR(150) NULL,
    customer_id UNIQUEIDENTIFIER NOT NULL,
    agent_id UNIQUEIDENTIFIER NULL,
    service_id UNIQUEIDENTIFIER NOT NULL,
    bill_account_ref NVARCHAR(200) NOT NULL,
    bill_amount DECIMAL(14,2) NOT NULL,
    fee_amount DECIMAL(14,2) NOT NULL,
    total_amount DECIMAL(14,2) NOT NULL,
    status NVARCHAR(30) NOT NULL,
    created_at DATETIME2(3) NOT NULL CONSTRAINT DF_payments_created_at DEFAULT SYSUTCDATETIME(),
    updated_at DATETIME2(3) NOT NULL CONSTRAINT DF_payments_updated_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT UQ_payments_reference UNIQUE (reference),
    CONSTRAINT FK_payments_customer FOREIGN KEY (customer_id) REFERENCES dbo.users(id),
    CONSTRAINT FK_payments_agent FOREIGN KEY (agent_id) REFERENCES dbo.users(id),
    CONSTRAINT FK_payments_service FOREIGN KEY (service_id) REFERENCES dbo.biller_services(id),
    CONSTRAINT CK_payments_amounts CHECK (
        bill_amount >= 0 AND fee_amount >= 0 AND
        total_amount = bill_amount + fee_amount
    ),
    CONSTRAINT CK_payments_status CHECK (
        status IN (N'INITIATED', N'FUNDS_HELD', N'SENT_TO_BILLER',
                   N'COMPLETED', N'FAILED', N'UNKNOWN', N'REJECTED', N'REFUNDED')
    )
);`,

  `/* 4. Wallet activity */
CREATE TABLE dbo.topups (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_topups PRIMARY KEY DEFAULT NEWID(),
    wallet_id UNIQUEIDENTIFIER NOT NULL,
    agent_id UNIQUEIDENTIFIER NULL,
    amount DECIMAL(14,2) NOT NULL,
    source NVARCHAR(30) NOT NULL,
    status NVARCHAR(30) NOT NULL,
    created_at DATETIME2(3) NOT NULL CONSTRAINT DF_topups_created_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT FK_topups_wallets FOREIGN KEY (wallet_id) REFERENCES dbo.wallets(id),
    CONSTRAINT FK_topups_agent FOREIGN KEY (agent_id) REFERENCES dbo.users(id),
    CONSTRAINT CK_topups_amount CHECK (amount > 0)
);`,

  `CREATE TABLE dbo.holds (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_holds PRIMARY KEY DEFAULT NEWID(),
    wallet_id UNIQUEIDENTIFIER NOT NULL,
    payment_id UNIQUEIDENTIFIER NOT NULL,
    amount DECIMAL(14,2) NOT NULL,
    status NVARCHAR(20) NOT NULL,
    created_at DATETIME2(3) NOT NULL CONSTRAINT DF_holds_created_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT UQ_holds_payment UNIQUE (payment_id),
    CONSTRAINT FK_holds_wallets FOREIGN KEY (wallet_id) REFERENCES dbo.wallets(id),
    CONSTRAINT FK_holds_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id),
    CONSTRAINT CK_holds_amount CHECK (amount > 0),
    CONSTRAINT CK_holds_status CHECK (status IN (N'ACTIVE', N'CAPTURED', N'RELEASED'))
);`,

  `CREATE TABLE dbo.ledger_entries (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_ledger_entries PRIMARY KEY DEFAULT NEWID(),
    wallet_id UNIQUEIDENTIFIER NOT NULL,
    payment_id UNIQUEIDENTIFIER NULL,
    topup_id UNIQUEIDENTIFIER NULL,
    entry_type NVARCHAR(30) NOT NULL,
    amount DECIMAL(14,2) NOT NULL,
    reason NVARCHAR(500) NULL,
    created_by UNIQUEIDENTIFIER NULL,
    created_at DATETIME2(3) NOT NULL CONSTRAINT DF_ledger_entries_created_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT FK_ledger_entries_wallets FOREIGN KEY (wallet_id) REFERENCES dbo.wallets(id),
    CONSTRAINT FK_ledger_entries_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id),
    CONSTRAINT FK_ledger_entries_topups FOREIGN KEY (topup_id) REFERENCES dbo.topups(id),
    CONSTRAINT FK_ledger_entries_creator FOREIGN KEY (created_by) REFERENCES dbo.users(id),
    CONSTRAINT CK_ledger_entries_type CHECK (
        entry_type IN (N'TOPUP', N'HOLD', N'HOLD_RELEASE', N'CHARGE',
                       N'FEE_INCOME', N'COMMISSION', N'REFUND')
    ),
    CONSTRAINT CK_ledger_entries_amount CHECK (amount > 0),
    CONSTRAINT CK_ledger_entries_source CHECK (
        NOT (payment_id IS NOT NULL AND topup_id IS NOT NULL)
    )
);`,

  `/* 5. Fees, commissions and refunds */
CREATE TABLE dbo.commissions (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_commissions PRIMARY KEY DEFAULT NEWID(),
    payment_id UNIQUEIDENTIFIER NOT NULL,
    agent_id UNIQUEIDENTIFIER NOT NULL,
    rate DECIMAL(5,2) NOT NULL,
    amount DECIMAL(14,2) NOT NULL,

    CONSTRAINT UQ_commissions_payment UNIQUE (payment_id),
    CONSTRAINT FK_commissions_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id),
    CONSTRAINT FK_commissions_agent FOREIGN KEY (agent_id) REFERENCES dbo.users(id),
    CONSTRAINT CK_commissions_values CHECK (rate >= 0 AND amount >= 0)
);`,

  `CREATE TABLE dbo.refunds (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_refunds PRIMARY KEY DEFAULT NEWID(),
    payment_id UNIQUEIDENTIFIER NOT NULL,
    amount DECIMAL(14,2) NOT NULL,
    status NVARCHAR(30) NOT NULL,
    reason NVARCHAR(500) NULL,
    requested_by UNIQUEIDENTIFIER NOT NULL,
    approved_by UNIQUEIDENTIFIER NULL,
    created_at DATETIME2(3) NOT NULL CONSTRAINT DF_refunds_created_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT FK_refunds_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id),
    CONSTRAINT FK_refunds_requested_by FOREIGN KEY (requested_by) REFERENCES dbo.users(id),
    CONSTRAINT FK_refunds_approved_by FOREIGN KEY (approved_by) REFERENCES dbo.users(id),
    CONSTRAINT CK_refunds_amount CHECK (amount > 0)
);`,

  `/* 6. Payment history, idempotency and retries */
CREATE TABLE dbo.payment_events (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_payment_events PRIMARY KEY DEFAULT NEWID(),
    payment_id UNIQUEIDENTIFIER NOT NULL,
    from_status NVARCHAR(30) NULL,
    to_status NVARCHAR(30) NOT NULL,
    reason NVARCHAR(500) NULL,
    occurred_at DATETIME2(3) NOT NULL CONSTRAINT DF_payment_events_occurred_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT FK_payment_events_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id)
);`,

  `CREATE TABLE dbo.idempotency_records (
    [key] NVARCHAR(200) NOT NULL CONSTRAINT PK_idempotency_records PRIMARY KEY,
    payment_id UNIQUEIDENTIFIER NULL,
    request_hash NVARCHAR(256) NOT NULL,
    response_json NVARCHAR(MAX) NULL,
    created_at DATETIME2(3) NOT NULL CONSTRAINT DF_idempotency_records_created_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT FK_idempotency_records_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id)
);`,

  `CREATE TABLE dbo.payment_retries (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_payment_retries PRIMARY KEY DEFAULT NEWID(),
    payment_id UNIQUEIDENTIFIER NOT NULL,
    attempt_number INT NOT NULL,
    scheduled_at DATETIME2(3) NOT NULL,
    status NVARCHAR(20) NOT NULL,

    CONSTRAINT FK_payment_retries_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id),
    CONSTRAINT UQ_payment_retries_attempt UNIQUE (payment_id, attempt_number),
    CONSTRAINT CK_payment_retries_attempt CHECK (attempt_number > 0),
    CONSTRAINT CK_payment_retries_status CHECK (status IN (N'PENDING', N'DONE'))
);`,

  `/* 7. Biller integration */
CREATE TABLE dbo.biller_callbacks (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_biller_callbacks PRIMARY KEY DEFAULT NEWID(),
    payment_id UNIQUEIDENTIFIER NULL,
    biller_reference NVARCHAR(150) NULL,
    result NVARCHAR(50) NOT NULL,
    duplicate BIT NOT NULL CONSTRAINT DF_biller_callbacks_duplicate DEFAULT 0,
    received_at DATETIME2(3) NOT NULL CONSTRAINT DF_biller_callbacks_received_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT FK_biller_callbacks_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id)
);`,

  `/* 8. Notifications */
CREATE TABLE dbo.notifications (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_notifications PRIMARY KEY DEFAULT NEWID(),
    payment_id UNIQUEIDENTIFIER NOT NULL,
    user_id UNIQUEIDENTIFIER NOT NULL,
    channel NVARCHAR(20) NOT NULL,
    template_code NVARCHAR(80) NOT NULL,
    message NVARCHAR(MAX) NOT NULL,
    status NVARCHAR(20) NOT NULL,
    attempts INT NOT NULL CONSTRAINT DF_notifications_attempts DEFAULT 0,
    sent_at DATETIME2(3) NULL,

    CONSTRAINT FK_notifications_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id),
    CONSTRAINT FK_notifications_users FOREIGN KEY (user_id) REFERENCES dbo.users(id),
    CONSTRAINT CK_notifications_channel CHECK (channel IN (N'SMS', N'EMAIL', N'PUSH')),
    CONSTRAINT CK_notifications_status CHECK (status IN (N'PENDING', N'SENT', N'UNDELIVERED')),
    CONSTRAINT CK_notifications_attempts CHECK (attempts >= 0)
);`,

  `/* 9. Reconciliation */
CREATE TABLE dbo.settlement_files (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_settlement_files PRIMARY KEY DEFAULT NEWID(),
    biller_id UNIQUEIDENTIFIER NOT NULL,
    settlement_date DATE NOT NULL,
    file_name NVARCHAR(255) NOT NULL,
    received_at DATETIME2(3) NOT NULL CONSTRAINT DF_settlement_files_received_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT FK_settlement_files_billers FOREIGN KEY (biller_id) REFERENCES dbo.billers(id)
);`,

  `CREATE TABLE dbo.settlement_records (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_settlement_records PRIMARY KEY DEFAULT NEWID(),
    settlement_file_id UNIQUEIDENTIFIER NOT NULL,
    payment_id UNIQUEIDENTIFIER NULL,
    biller_reference NVARCHAR(150) NULL,
    amount DECIMAL(14,2) NOT NULL,
    biller_status NVARCHAR(50) NOT NULL,

    CONSTRAINT FK_settlement_records_files FOREIGN KEY (settlement_file_id) REFERENCES dbo.settlement_files(id),
    CONSTRAINT FK_settlement_records_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id),
    CONSTRAINT CK_settlement_records_amount CHECK (amount >= 0)
);`,

  `CREATE TABLE dbo.reconciliation_differences (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_reconciliation_differences PRIMARY KEY DEFAULT NEWID(),
    settlement_file_id UNIQUEIDENTIFIER NOT NULL,
    payment_id UNIQUEIDENTIFIER NULL,
    difference_type NVARCHAR(80) NOT NULL,
    review_status NVARCHAR(30) NOT NULL,
    support_note NVARCHAR(MAX) NULL,

    CONSTRAINT FK_reconciliation_differences_files FOREIGN KEY (settlement_file_id) REFERENCES dbo.settlement_files(id),
    CONSTRAINT FK_reconciliation_differences_payments FOREIGN KEY (payment_id) REFERENCES dbo.payments(id)
);`,

  `/* 10. Audit log */
CREATE TABLE dbo.audit_log (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_audit_log PRIMARY KEY DEFAULT NEWID(),
    actor_id UNIQUEIDENTIFIER NULL,
    action NVARCHAR(100) NOT NULL,
    entity_type NVARCHAR(100) NOT NULL,
    entity_id UNIQUEIDENTIFIER NULL,
    reason NVARCHAR(500) NULL,
    occurred_at DATETIME2(3) NOT NULL CONSTRAINT DF_audit_log_occurred_at DEFAULT SYSUTCDATETIME(),

    CONSTRAINT FK_audit_log_actor FOREIGN KEY (actor_id) REFERENCES dbo.users(id)
);`,

  `/* Helpful indexes for common lookups and joins */
CREATE INDEX IX_payments_customer_created ON dbo.payments(customer_id, created_at DESC);
CREATE INDEX IX_payments_status_created ON dbo.payments(status, created_at);
CREATE INDEX IX_ledger_entries_wallet_created ON dbo.ledger_entries(wallet_id, created_at);
CREATE INDEX IX_payment_events_payment_occurred ON dbo.payment_events(payment_id, occurred_at);
CREATE INDEX IX_notifications_status ON dbo.notifications(status);
CREATE INDEX IX_settlement_records_file ON dbo.settlement_records(settlement_file_id);
CREATE INDEX IX_reconciliation_differences_file ON dbo.reconciliation_differences(settlement_file_id);
CREATE INDEX IX_biller_services_biller ON dbo.biller_services(biller_id);`
];

const tablesToDrop = [
  "audit_log",
  "reconciliation_differences",
  "settlement_records",
  "notifications",
  "biller_callbacks",
  "payment_retries",
  "payment_events",
  "idempotency_records",
  "refunds",
  "commissions",
  "ledger_entries",
  "holds",
  "topups",
  "payments",
  "promotions",
  "input_fields",
  "biller_services",
  "settlement_files",
  "billers",
  "fee_rules",
  "wallets",
  "users"
];

exports.up = async function (knex) {
  for (const statement of statements) {
    await knex.raw(statement);
  }
};

exports.down = async function (knex) {
  for (const table of tablesToDrop) {
    await knex.raw(
      `IF OBJECT_ID(N'dbo.${table}', N'U') IS NOT NULL
       DROP TABLE dbo.${table};`
    );
  }
};
