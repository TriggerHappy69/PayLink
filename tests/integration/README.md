# PayLink Integration Tests

These tests call the running PayLink API and query SQL Server directly. They use only the isolated `PayLink_Test` database. The existing Unit Tests are not modified.

## Current test stack

The test compose stack is already running with these host ports:
- API: `http://127.0.0.1:5001`
- SQL Server: `127.0.0.1:1434`

The test environment defaults in `support/environment.js` match these ports and the `PayLink_Test` database.

## Run from PowerShell

From the PayLink project root, make sure the stack and migrations are ready, then run:

```powershell
$env:NODE_ENV='test'
$env:RUN_INTEGRATION_TESTS='true'
$env:PAYLINK_TEST_STACK='isolated-compose'
$env:PAYLINK_API_URL='http://127.0.0.1:5001'
$env:DB_HOST='127.0.0.1'
$env:DB_PORT='1434'
$env:DB_NAME='PayLink_Test'
$env:DB_USER='sa'
# Set DB_PASSWORD to the same SQL Server SA password used by the isolated test stack.
$env:DB_PASSWORD=$env:MSSQL_SA_PASSWORD
npm run test:integration
```

If `MSSQL_SA_PASSWORD` is not set in the current PowerShell session, set `DB_PASSWORD` securely in that session before running the tests. Do not put credentials in source files.

## SMS outage case (HC-05)

The default test accepts either `SENT` or `UNDELIVERED`, because the mock SMS provider is normally healthy. To specifically verify outage handling, configure the test stack with `MOCK_SMS_FAIL=true`, recreate/restart the `mock-sms` service, and set:

```powershell
$env:EXPECT_SMS_OUTAGE='true'
```

Then rerun the suite. HC-05 must observe `UNDELIVERED`. Restore `MOCK_SMS_FAIL=false` after the test.

## Covered cases

- HC-01 duplicate payment request / idempotency and one hold.
- HC-02 ElectroCo timeout / UNKNOWN and funds held.
- HC-03 AquaCo refusal / released hold and SMS reason.
- HC-04 concurrent payments against one wallet.
- HC-05 SMS provider outage.
- HC-06 duplicate TopUpNet callback.
- HC-07 settlement discrepancy requiring review.
- HC-08 adapter-factory extension check.

The tests are opt-in and refuse to run unless `NODE_ENV=test`, `RUN_INTEGRATION_TESTS=true`, and `PAYLINK_TEST_STACK=isolated-compose` are set.


### HC-05: verify a real SMS provider outage

Run the isolated stack with `MOCK_SMS_FAIL=true` and set `EXPECT_SMS_OUTAGE=true` in the test process. The mock returns HTTP 503 for every SMS attempt; HC-05 requires the payment to remain COMPLETED and the notification to finish as UNDELIVERED after exactly three attempts.

For example, in PowerShell before starting the stack:

```powershell
$env:MOCK_SMS_FAIL = "true"
docker compose -p paylink-test -f docker-compose.test.yml up -d --build mock-sms app
$env:EXPECT_SMS_OUTAGE = "true"
node --test tests/integration/*.test.js
```

For the normal-delivery run, set `MOCK_SMS_FAIL=false` and remove `EXPECT_SMS_OUTAGE` (or set it to `false`).

HC-06 now dispatches through the TopUpNet adapter and waits for the TopUpNet mock, configured with `DUPLICATE_CALLBACK=true`, to deliver both callbacks. It no longer posts two callbacks directly from the test.
