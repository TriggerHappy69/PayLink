# PayLink Architecture Quality Analysis

## Performance

The modular monolith avoids network calls between internal modules and uses one SQL Server connection pool. This keeps internal payment orchestration relatively direct. The database is the main shared resource, so concurrent wallet operations must serialize/lock correctly and queries must be indexed around payment references, wallet IDs, and biller/service IDs. External biller protocols have different latency characteristics; live billers use configured timeouts, while NetCo uses a batch workflow. The assignment's 100-payments-per-second target has not been measured in this workspace. A repeatable load test and its output are still required before making a performance claim.

## Availability

A single API process and shared SQL Server are simple to operate but are shared failure points. RabbitMQ moves Notifications and Reconciliation work away from the synchronous payment response, reducing the effect of a slow SMS or Push provider on payment completion. Durable queues preserve pending messages while consumers are offline, but the current wrapper still needs dead-letter handling, retry policy, publisher confirms, and monitoring. The biller adapters isolate protocol failures; the outage-isolation target must be verified by a test in which one mock biller is unavailable while the others continue to work.

## Modifiability

The adapter and factory structure isolates biller protocol differences, and fee strategies isolate fee calculation algorithms. The payment state machine centralizes allowed transitions. These choices reduce the number of locations that need to change for common policy updates. The shared database and direct service references create coupling that should be watched as the codebase grows. The ElectroCo v2 requirement is not yet proven: its exact v2 field names and signing contract are absent from the supplied brief, so the adapter change cannot be implemented safely without those details.

## Quality evidence still needed

- Run load testing at the required 100 payments per second for one minute and save the result.
- Run biller outage isolation against the Docker test stack.
- Run the asynchronous notification and reconciliation flows with RabbitMQ and save the CI evidence.
- Run the API/database hard-case suite and save the passing test report.
