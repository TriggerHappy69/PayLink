# NetCo Mock Biller (CSV batch)

- `GET /health` health check
- `POST /batches` accepts a raw CSV body with headers `paymentReference,accountNumber,amount` and `x-batch-reference`.
- `GET /batches/:batchReference/results` returns HTTP 202 until the settlement delay has elapsed, then returns a CSV file with `paymentReference,status,billerReference,message`.

The mock delays settlement by `RESULT_DELAY_MS` (default 15 seconds) so the next-morning batch workflow can be demonstrated without waiting overnight. This is a simulation, not a real scheduler.
