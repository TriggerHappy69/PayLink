# PayLink – Testing, TDD Evidence, and Coverage

## 1. Testing Overview

PayLink uses automated unit and integration tests to verify business rules, payment processing, wallet integrity, biller communication, notifications, and reconciliation. The integration hard-case suite is located at:

`tests/integration/hard-cases.test.js`

The suite contains eight scenarios (HC-01 to HC-08), described below. The test suite is designed to run against the isolated integration stack defined in `docker-compose.test.yml`.

## 2. Hard-Case Test Evidence

| ID | Scenario | Expected result / evidence checked |
|---|---|---|
| HC-01 | Duplicate payment request | Concurrent requests with the same idempotency key return the same payment reference. Only one payment, one hold, and one HOLD ledger entry are created. |
| HC-02 | ElectroCo timeout | The payment remains `UNKNOWN`; the hold remains `ACTIVE`; the held ledger total remains equal to the payment amount. |
| HC-03 | AquaCo rejection | The payment is moved to the failure/refund outcome (`REFUNDED` in the test); the hold is `RELEASED`; a failure event and explanatory SMS notification are recorded. |
| HC-04 | Concurrent wallet spending | With a wallet balance of 100.00 and two concurrent requests of 80.00, exactly one request succeeds and one is rejected with HTTP 409. The wallet is not overspent and only one active hold remains. |
| HC-05 | SMS provider outage | Payment completion is not rolled back by an SMS outage. The notification is stored as `UNDELIVERED` after three attempts when outage mode is enabled; otherwise it is expected to be `SENT`. |
| HC-06 | Duplicate TopUpNet callback | Two callbacks are persisted, the second is marked duplicate, the payment is completed, and only one `CHARGE` ledger entry is created. |
| HC-07 | Settlement mismatch | A failed settlement record for a completed payment creates a reconciliation difference that remains open/pending review. |
| HC-08 | Add a new biller adapter | A new adapter can be registered and retrieved through the factory without changing existing modules. |

**Test source:** `tests/integration/hard-cases.test.js`.

**Execution evidence to attach:** Add a screenshot or CI run link showing the integration suite completed with all eight HC tests passing. The test source alone demonstrates that the cases are implemented, but the CI/test-run result demonstrates that they passed.

## 3. Code Coverage

The project requirement is **more than 70% line coverage for domain logic**, enforced by the CI coverage gate.

The workflow file in the supplied project archive is `.github/workflows/tests.yml`. Its unit-test job installs dependencies and runs:

```bash
npm ci
npm run test:coverage:gate
```

The workflow labels this step as enforcing 70% line coverage.

### Recorded coverage result (local unit-test run)

The submitted terminal output for `npm run test:coverage` reports:

| Metric | Recorded result |
|---|---:|
| Unit tests passed | **123** |
| Unit tests failed | **0** |
| Line coverage — all instrumented files | **92.76%** |
| Branch coverage — all instrumented files | **85.14%** |
| Function coverage — all instrumented files | **93.69%** |
| Required line-coverage threshold | **70%** |

<small>Important: 92.76% is the report's `all files` aggregate. The command output does not provide a separate aggregate limited only to domain-logic files, so this document does not relabel the all-files figure as domain-only coverage. It is above the stated 70% threshold, but the CI coverage-gate result must be confirmed from an actual GitHub Actions run.</small>

Examples of domain-related files shown in the report:

| File | Line coverage |
|---|---:|
| `commission.service.js` | 100.00% |
| `fee.service.js` | 92.62% |
| `paymentIdempotency.js` | 100.00% |
| `payments.validations.js` | 100.00% |
| `paymentStateMachine.js` | 100.00% |
| `money.js` | 92.19% |

**Execution command:** `npm run test:coverage`  
**Result:** 123 passed, 0 failed, 0 skipped.  
**Evidence:** attach the terminal output supplied for this run. Do not mark the CI gate as passed until the corresponding workflow run confirms it.

## 4. TDD Evidence in Git History

For at least three features, the Git history must show the test-first development cycle. Each feature should have three identifiable commits:

1. **Red – failing test:** add or update the test first and record that it fails for the expected reason.
2. **Green – implementation:** implement the minimum production-code change needed to make the test pass.
3. **Refactor – cleanup:** improve the implementation while keeping the tests passing.

Use the following table to record the actual commits from the repository:

| Feature | Red – failing test commit | Green – implementation commit | Refactor commit |
|---|---|---|---|
| Feature 1: [NAME] | [COMMIT SHA] | [COMMIT SHA] | [COMMIT SHA] |
| Feature 2: [NAME] | [COMMIT SHA] | [COMMIT SHA] | [COMMIT SHA] |
| Feature 3: [NAME] | [COMMIT SHA] | [COMMIT SHA] | [COMMIT SHA] |

**Important:** Do not create documentation that claims historical TDD evidence if the commits do not show it. If the earlier development was not committed test-first, create genuine Red/Green/Refactor commits for real changes now. Preserve the actual commit order and test output; do not rewrite or fabricate history.

## 5. CI Pipeline Evidence

The supplied `.github/workflows/tests.yml` workflow is triggered on pushes and pull requests. It checks out the repository, configures Node.js 22, installs dependencies with `npm ci`, and runs the coverage-gate script.

Attach evidence from the final CI run:

- [ ] Workflow completed successfully.
- [x] Local unit-test run passed: 123 passed, 0 failed.
- [x] Local aggregate line coverage is 92.76% (above 70%); this is the all-files figure, not a separately calculated domain-only aggregate.
- [ ] GitHub Actions coverage gate passed above the 70% threshold.
- [ ] Integration hard-case suite HC-01 through HC-08 passed (include the relevant CI job or test-run output).

Only check an item after confirming it in the final repository/CI run. If integration tests are run separately from this workflow, identify the separate job or command used rather than implying that the current workflow runs them.

## 6. Evidence Checklist for Submission

- [ ] `tests/integration/hard-cases.test.js` is included in the submitted repository.
- [ ] Evidence shows HC-01 through HC-08 passing.
- [x] The actual local all-files line coverage result (92.76%) is recorded; a domain-only aggregate was not separately reported.
- [ ] The final CI run shows the coverage gate passing.
- [ ] Three features have genuine Red, Green, and Refactor commits.
- [ ] Commit SHAs (or links) are recorded in the TDD table.
- [ ] Screenshots or CI links are included in the final report/appendix.

---

*Coverage figures in this document are transcribed from the user's supplied local terminal output dated 18 December 2026. They prove the reported local unit-test and aggregate coverage result; they do not by themselves prove a successful GitHub Actions run, an isolated domain-only aggregate, or the required three Red/Green/Refactor commit sequences. Those items require their own repository/CI evidence.*
