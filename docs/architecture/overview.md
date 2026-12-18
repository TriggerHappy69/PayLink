# PayLink Architecture Overview

## Style

PayLink is implemented as a layered modular monolith. The Express application is the deployment/composition root; modules are separated by business capability but share one application process and SQL Server connection.

## Component view

```mermaid
flowchart TB
    Client[Web client / CLI / API consumer] --> API[Express API - Paylink.js]
    API --> ACC[Accounts and Wallets]
    API --> CAT[Biller Catalog]
    API --> PAY[Payment Processing]
    API --> INT[Biller Integration]
    API --> FEE[Fees and Commission]
    API --> NOTIF[Notifications]
    API --> REC[Reconciliation]
    ACC --> DB[(SQL Server / Knex)]
    CAT --> DB
    PAY --> DB
    INT --> DB
    FEE --> DB
    NOTIF --> DB
    REC --> DB
    INT --> EC[ElectroCo mock]
    INT --> AC[AquaCo mock]
    INT --> TU[TopUpNet mock]
    INT --> NC[NetCo batch mock]
    PAY -->|payment.outcome| MQ[(RabbitMQ topic exchange)]
    MQ -->|durable queue| NOTIF
    MQ -->|durable queue| REC
    NOTIF --> SMS[Mock SMS]
    NOTIF --> PUSH[Mock Push]
```

## Runtime responsibilities

| Component | Responsibility |
|---|---|
| Express composition root | Creates shared DB connection, attaches services, mounts routes, exposes readiness, starts event consumers. |
| Accounts and Wallets | Customers/agents, wallets, ledger, holds, top-ups, refunds. |
| Biller Catalog | Biller/service metadata and service input/amount constraints. |
| Payment Processing | Payment creation, idempotency, state transitions, orchestration, wallet holds and ledger entries. |
| Biller Integration | Adapter selection, protocol translation, callbacks, retry behavior and NetCo batch exchange. |
| Fees and Commission | Fee strategies, promotion override, agent commission. |
| Notifications | SMS and Push template/delivery/retry behavior, including payment outcome consumer. |
| Reconciliation | Settlement file parsing, comparing provider records, recording differences, payment outcome event handling. |
| SQL Server | Shared relational persistence. Logical ownership is described in ADR-0003. |
| RabbitMQ | Asynchronous payment outcome distribution. |

## Important boundary

Notifications and Reconciliation have RabbitMQ consumers, but they are still modules in the same Node.js application and share the same database. They are not independently deployed microservices. The event bus wrapper currently logs consumer errors and rejects failed messages without a configured dead-letter retry flow; publisher confirms and an outbox are not implemented. Those are reliability improvements to consider before production use.
