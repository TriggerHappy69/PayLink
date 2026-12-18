# PayLink Hard-Case Test Matrix

The student brief requires at least one automated test for each of the eight situations in section 2.7. The repository contains these integration tests in `tests/integration/hard-cases.test.js`.

| ID | Required situation | Automated test | Key assertions in the current test source |
|---|---|---|---|
| HC-01 | Same payment is submitted twice because of a slow network | `HC-01 duplicate payment request creates one payment and one hold` | Both requests return the same payment reference; one payment, one hold, and one HOLD ledger entry exist |
| HC-02 | ElectroCo takes 12 seconds to answer | `HC-02 ElectroCo 12-second timeout leaves payment UNKNOWN and funds held` | Payment is `UNKNOWN`; hold is `ACTIVE`; held ledger total remains reserved |
| HC-03 | AquaCo rejects the payment | `HC-03 AquaCo rejection fails payment, releases hold and records SMS reason` | A `FAILED` payment event exists, the hold is released, final state is `REFUNDED`, and an SMS record contains the failure reason |
| HC-04 | Two simultaneous payments compete for an insufficient wallet balance | `HC-04 concurrent payments cannot overspend one wallet` | One payment is created and one rejected; available balance is non-negative; only one active hold remains |
| HC-05 | SMS provider is unavailable when payment completes | `HC-05 SMS outage does not roll back completed payment and stores UNDELIVERED` | Payment stays `COMPLETED`; with `EXPECT_SMS_OUTAGE=true`, SMS reaches `UNDELIVERED` after exactly three attempts |
| HC-06 | TopUpNet sends the same success callback twice | `HC-06 TopUpNet mock sends duplicate success callback and it is applied once` | Two callbacks are persisted, one is marked duplicate, payment completes, and only one CHARGE entry exists |
| HC-07 | Settlement file says a PayLink-failed payment succeeded or vice versa | `HC-07 settlement failure against completed payment creates review discrepancy` | Reconciliation creates a difference record and leaves it open/awaiting review |
| HC-08 | A new biller is added | `HC-08 a new biller adapter can be injected without editing existing modules` | A test adapter can be registered in the factory and retrieved without changing existing adapters |

## Running the tests

The tests are opt-in and require the isolated Docker Compose test stack. Follow `tests/integration/README.md`.

```bash
docker compose -p paylink-test -f docker-compose.test.yml up -d --build
docker compose -p paylink-test -f docker-compose.test.yml exec -e PAYLINK_API_URL=http://127.0.0.1:5000 app npm run test:integration
```

For HC-05's outage branch, set `MOCK_SMS_FAIL=true` in `.env`, recreate the test `mock-sms` and `app` services, and add `EXPECT_SMS_OUTAGE=true` to the test command.

## Execution status

The source archive contains all eight test definitions. They were **not executed in this work environment** because Docker is unavailable here. Their presence is not the same as a passing integration run. Add the real CI run URL and outcome after executing the isolated stack.
