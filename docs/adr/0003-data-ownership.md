# ADR-0003: Data Ownership and Database Strategy

- **Status:** Accepted as the current Phase 2 design
- **Date:** 2026-12-18
- **Decision owners:** PayLink project team

## Context

Payments, wallets, holds, ledger entries, commissions, callbacks, notifications, and settlement records are related. The assignment requires a relational database, stored migrations, and accurate handling of money and duplicate operations.

## Options considered

| Option | Benefits | Costs / risks |
|---|---|---|
| One shared SQL Server database with logical module ownership (selected) | Simple local setup; cross-module transactions; one migration history; convenient reconciliation queries | Modules can become coupled through shared tables; ownership is conventional rather than enforced by separate databases |
| Database per module/service | Stronger ownership and independent schema evolution | Cross-module payment/ledger workflows need distributed coordination; additional deployment and backup complexity |
| Separate read model plus shared write database | Can improve query performance and isolate reporting | Additional synchronization and eventual-consistency complexity |

## Decision

Use one SQL Server database (`PayLink`) accessed through a shared Knex connection. Keep tables logically grouped by module and store all schema evolution in `migrations/`. Current migrations create 24 tables, including two NetCo batch persistence tables.

## Logical ownership map

| Module | Primary tables / data areas |
|---|---|
| Accounts and Wallets | `users`, `wallets`, `topups`, `holds`, `ledger_entries`, `refunds` |
| Biller Catalog | `billers`, `biller_services`, `input_fields`, `fee_rules`, `promotions` |
| Payment Processing | `payments`, `payment_events`, `idempotency_records`, `payment_retries` |
| Biller Integration | `biller_callbacks`, `netco_batches`, `netco_batch_payments` |
| Fees and Commission | `commissions`, `fee_rules`, fee-related configuration |
| Notifications | `notifications` |
| Reconciliation | `settlement_files`, `settlement_records`, `reconciliation_differences` |
| Cross-cutting audit | `audit_log` |

Some tables are read by more than one module; this table identifies the primary logical owner, not an enforced database permission boundary.

## Consequences

- Keep migrations in source control and apply them through the database bootstrap step.
- Do not store wallet balances as independently mutable values; derive them from ledger entries.
- Keep money as exact decimal database values and integer piastres in calculations.
- If the system is split into services later, define a migration plan for data ownership before moving tables.
