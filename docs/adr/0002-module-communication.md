# ADR-0002: Module Communication

- **Status:** Accepted
- **Date:** 2026-12-18
- **Decision owners:** PayLink project team

## Context

Payment Processing coordinates bill inquiries, holds, biller dispatch, payment-state transitions, charges, and agent commissions. Notifications and Reconciliation do not need to block the payment API response once the financial outcome is committed.

## Options considered

| Option | Benefits | Costs / risks |
|---|---|---|
| Direct synchronous service calls for every module | Simple call flow and immediate result/error propagation | Slow or unavailable notification providers can delay the payment request; stronger runtime coupling |
| Direct calls for transactional work plus RabbitMQ events for asynchronous work (selected) | Keeps wallet/payment work within the main transaction flow; decouples notification delivery and reconciliation audit processing; durable queues | Eventual consistency; consumer monitoring and retry/dead-letter policy required; delivery can be repeated |
| Event bus for all module communication | Uniform asynchronous model | Harder transaction consistency for holds, charges, and payment state; more complex debugging and ordering |

## Decision

Keep direct service calls for financial operations that must be coordinated transactionally. Publish `payment.outcome` after the payment outcome transaction completes. The Notifications module consumes that event through `paylink.notifications.payment-outcome`; Reconciliation consumes it through `paylink.reconciliation.payment-outcome`. Reconciliation also publishes `reconciliation.completed` after saving a report.

## Implementation references

- Publisher: `Modules/Payment Processing/payments.service.js`
- Broker wrapper: `infrastructure/eventBus.js`
- Notifications consumer: `Modules/Notifications/notifications.service.js`
- Reconciliation consumer and publisher: `Modules/Reconciliation/reconciliation.service.js`
- Wiring: `Paylink.js`
- Local broker: RabbitMQ service in `docker-compose.yml`

## Consequences and known limitations

- The payment state and ledger transaction is committed before publishing the outcome event. A broker outage must not roll back a completed financial transaction.
- Notifications uses a unique notification claim per payment/channel/template to avoid sending the same message twice on replay.
- Reconciliation's payment outcome handler currently records an audit-log entry; duplicate-event idempotency for that audit consumer is not yet implemented.
- The current event-bus wrapper acknowledges after handler completion and negatively acknowledges failed messages without requeue. A production design should add a dead-letter queue, bounded retry/backoff, publisher confirms, observability, and an outbox for reliable event publication.
- A Docker/RabbitMQ integration run is still required to verify the full asynchronous path end to end.
