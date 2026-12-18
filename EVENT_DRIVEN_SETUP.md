# PayLink Event-Driven Setup (Phase 2)

This change keeps the existing payment, wallet, ledger, notification delivery, and reconciliation logic.
It adds RabbitMQ as the message broker.

## Events
- `payment.outcome`: published by Payment Processing after a payment outcome is committed. The Notifications module consumes it and sends the existing SMS/Push notifications.
- `reconciliation.completed`: published by Reconciliation after a settlement reconciliation report is saved.

## Run
From the PayLink project folder:

```powershell
docker compose up -d --build
docker compose ps
docker compose logs -f app rabbitmq
```

RabbitMQ management UI: http://localhost:15672
Default local credentials: `guest` / `guest`

No database migration is required for this change.

## Notes
- The existing notification retry and duplicate-protection logic remains in place.
- A broker publish failure is logged and does not roll back a completed financial transaction.
- This is the minimal broker integration; it does not add separate worker containers or an Outbox table.
