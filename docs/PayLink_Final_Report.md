# **PAYLINK** 

Year Work Project · Phase 2 Final Report 

A modular bill-payment and digital-wallet backend 

|**TEAM MEMBER**|**STUDENT ID**|
|---|---|
|Ali ElSayed Ahmed|20246071|
|Ahmed Hossam Mohamed|20246002|
|Mazen Ali Ismael|20246157|



**Submission date:** 18 December 2026 

**Technology:** Node.js · Express · SQL Server · Knex · Docker · GitHub Actions 

Repository: github.com/TriggerHappy69/PayLink · Branch: final-project 

## **Contents** 

1. Executive Summary 

2. Scope and Business Requirements 

3. Architecture and Data Design 

4. Design Pattern Catalogue 

5. API and Command-Line Client 

6. Testing and Quality Results 

7. CI/CD and Deployment 

8. Architecture Decisions and Change Readiness 

9. AI-Assisted Development 

10. Conclusion and References 

## **1. Executive Summary** 

PayLink is a backend platform for customers and agents to pay utility and service bills from digital wallets. It provides account and wallet operations, biller discovery, bill inquiry, fee calculation, payment processing, external biller integration, notifications and settlement reconciliation. The implementation uses a modular Node.js/Express application backed by Microsoft SQL Server, with Knex migrations and Docker Compose. 

The principal engineering challenge is financial correctness when external providers respond slowly, fail, or return asynchronous results. PayLink models payment states explicitly, reserves wallet funds before dispatch, uses idempotency keys to prevent duplicate requests, and records money movements through ledger entries. 

The latest test run supplied for this report recorded **129 passing tests and no failures** , with **96.32% line coverage, 84.67% branch coverage and 95.65% function coverage** for the measured unit-test run. These percentages describe that run's measured scope, not necessarily every service or all end-to-end behaviour. 

**Verification boundaries.** The repository contains eight hard-case integration test definitions, but their successful execution is not established by the evidence reviewed. The ElectroCo v2 contract is not fully specified in the supplied brief, so implementation of its field mapping and request signing is not claimed as complete. 

PAYLINK | PHASE 2 FINAL REPORT 

2 

## **2. Scope and Business Requirements** 

The system supports a customer journey in which a bill is identified, its amount and service fee are displayed, and payment is made from a wallet. Agents can initiate payments on behalf of customers. Provider differences are isolated so that the core payment workflow does not depend on a biller's protocol. 

|**MODULE**|**RESPONSIBILITY**|
|---|---|
|Accounts and Wallets|Customer and agent accounts, verification levels, wallet operations, top-ups and financial records.|
|Biller Catalog|Biller/service configuration, required input fields, amount limits and activation state.|
|Payment Processing|Payment orchestration, lifecycle validation, idempotency, wallet holds and outcome handling.|
|Biller Integration|Provider adapters, request/response mapping, timeouts, retries, callbacks and batch operations.|
|Fees and Commission|Fixed, percentage and tiered fees, promotions and agent commission calculation.|
|Notifications|Customer-facing payment outcome messages and delivery tracking.|
|Reconciliation|Settlement import, payment matching, discrepancy detection and support review.|



### **Core business constraints** 

- Single payments are constrained to EGP 5–10,000; daily limits depend on account verification. 

- Electricity and water use a fixed EGP 2.50 fee; mobile top-up uses 1.5% with a EGP 1 minimum; internet uses a tiered fee. 

- Agent commission is 40% of the service fee and is credited only after successful payment completion. 

- A biller timeout is an uncertain outcome, not a confirmed failure. Funds remain held while the payment is UNKNOWN. 

- Money calculations use integer piastres and decimal-safe database types rather than binary floating-point arithmetic. 

The money utilities convert EGP values into integer piastres for calculations. SQL Server DECIMAL columns store monetary values. This approach reduces rounding errors in fees, totals and ledger operations. 

PAYLINK | PHASE 2 FINAL REPORT 

3 

## **3. Architecture and Data Design** 

PayLink follows a layered modular-monolith structure. Express routes expose HTTP operations; controllers handle request/response concerns; services implement business operations; adapters isolate external protocols; and Knex provides database access. Modules have distinct folders and route/service boundaries while sharing one application process and relational database. 

This structure keeps deployment and local development straightforward while retaining boundaries that can be be extracted later. It is appropriate where payment operations require database transactions across payments, wallet holds, ledger entries and payment history. 

### **External integration model** 

ElectroCo uses REST/JSON and confirms immediately. AquaCo uses SOAP-style XML over HTTP with different field names and error codes. TopUpNet accepts a request and later calls a callback endpoint. NetCo uses batch-oriented file exchange. Adapters normalize these interactions into internal outcomes so payment processing does not need to understand provider-specific wire formats. 

### **Payment lifecycle** 

|**FROM**|**EVENT / CONDITION**|**TO**|
|---|---|---|
|INITIATED|Funds and checks pass|FUNDS_HELD|
|INITIATED|Insufficient funds or rejected check|REJECTED|
|FUNDS_HELD|Request dispatched to biller|SENT_TO_BILLER|
|SENT_TO_BILLER|Definitive biller response|COMPLETED / FAILED|
|SENT_TO_BILLER|Timeout / no definitive response|UNKNOWN|
|UNKNOWN|Later definitive response or reconciliation|COMPLETED / FAILED|
|FAILED|Funds released|REFUNDED|



### **Persistence** 

The schema includes users, wallets, billers, services, fee rules, payments, holds, ledger entries, commissions, refunds, payment events, idempotency records, retries, callbacks, notifications, settlement files, settlement records, reconciliation differences and audit records. Follow-up migrations add payment input data, notification deduplication and NetCo batch persistence. Foreign keys, uniqueness/check constraints and indexes support integrity and lookups. 

The ledger is the financial history. A hold reserves funds while the external result is pending; a confirmed success captures the amount, while a definitive failure releases the hold. 

PAYLINK | PHASE 2 FINAL REPORT 

4 

## **4. Design Pattern Catalogue** 

The patterns below address concrete variation points. Their value is the separation of responsibilities and the reduction of changes required when rules or providers vary. 

|**PATTERN**|**APPLICATION**|**LOCATION**|
|---|---|---|
|Adapter|Normalizes provider-specific protocols, payloads and outcomes behind a<br>common biller interface.|Modules/Biller Integration/adapters/|
|Factory|Selects a biller adapter or fee strategy from provider/rule configuration.|BillerAdapterFactory.js; fee.service.js|
|Strategy|Encapsulates fixed, percentage and tiered fee algorithms as independent<br>calculation strategies.|Modules/Fees and<br>Commission/fee.service.js|
|Decorator|Wraps the selected fee strategy with promotion behaviour; an active promotion<br>overrides the normal fee.|PromotionDecorator in fee.service.js|
|State|Centralizes permitted payment transitions and rejects invalid lifecycle changes.|Modules/Payment<br>Processing/paymentStateMachine.js|



### **Rationale and review** 

**Adapter and Factory:** billers use different protocols and response semantics. The adapter isolates protocol details; the factory selects the provider implementation. This supports adding or replacing integrations without rewriting payment orchestration. 

**Strategy and Decorator:** fee algorithms vary by service configuration. Strategies keep calculations small and testable. Promotion behaviour is layered around the selected strategy rather than duplicated in each algorithm. 

**State:** a payment cannot move arbitrarily between statuses. The transition map is the authoritative check, particularly for UNKNOWN, which must not be refunded until a definitive failure is known. 

AI-generated refactoring suggestions were treated as proposals. Changes were reviewed against the business rules, decimal-safe money handling, module boundaries and the risk of duplicate effects from retries or callbacks. Unnecessary abstraction and unsupported assumptions were rejected or corrected. 

PAYLINK | PHASE 2 FINAL REPORT 

5 

## **5. API and Command-Line Client** 

The backend exposes REST endpoints through module-owned route files. The repository includes an OpenAPI route catalogue listing 42 module routes plus the health endpoint. Request and response schemas should be checked against controllers and validators before the catalogue is treated as a complete external contract. 

The CLI is a terminal-based client of the existing REST API. It does not connect directly to SQL Server or duplicate domain rules. It sends HTTP requests to the backend, uses a configurable API base URL, and prompts for JSON request bodies where needed. Validation and business rules remain on the server. 

### **CLI capabilities** 

- Accounts and wallets: registration, customer lookup/update, verification upgrade, wallet summary and top-up. 

- Biller catalog: browse/manage billers, services, fee rules, promotions and daily limits. 

- Payment processing: inquiry, payment creation with an Idempotency-Key and status lookup. 

- Biller integration: inquiry/dispatch, TopUpNet callback support and NetCo batch operations. 

- Fees, commissions, notifications and reconciliation: fee calculation, commission records, delivery records, settlement import 

- and discrepancy review. 

### **Run instructions** 

From the project root, start the backend and dependencies using the documented Docker Compose setup, then run `npm run cli` . The default API URL is `http://localhost:5000` . Set `PAYLINK_API_URL` to target another backend. Detailed usage is in `cli/README.md` . 

PAYLINK | PHASE 2 FINAL REPORT 

6 

## **6. Testing and Quality Results** 

The unit suite uses Node.js's built-in test runner. The latest coverage output provided for this report records: 

|**MEASURE**|**RESULT**|**INTERPRETATION**|
|---|---|---|
|Unit tests|129 passed · 0 failed|All tests in the reported run passed.|
|Line coverage|96.32%|Above the assignment's 70% threshold for the measured scope.|
|Branch coverage|84.67%|Measures exercised conditional paths.|
|Function coverage|95.65%|Measures functions invoked by the suite.|



### **Coverage scope** 

Coverage must be interpreted with its denominator. The percentages above describe the reported unit-test run and the files loaded by that run. They should not be represented as coverage of every domain service unless the full coverage report confirms that all domain services are included. The CI workflow enforces a 70% line-coverage threshold for its unit-test command. 

### **Eight hard-case scenarios** 

|**#**|**SCENARIO**|**EXPECTED SAFETY PROPERTY**|
|---|---|---|
|1|Duplicate payment request|One payment and one hold for a repeated idempotency key.|
|2|ElectroCo 12-second timeout|UNKNOWN status; funds remain held pending resolution.|
|3|AquaCo rejection|Failure recorded, hold released and customer notification created.|
|4|Concurrent wallet payments|Only affordable payment succeeds; balance never becomes negative.|
|5|SMS provider outage|Payment completes independently of notification delivery; retries end as undelivered.|
|6|Duplicate TopUpNet callback|Payment is applied once; duplicate callback is recorded.|
|7|Settlement mismatch|A reconciliation difference is created for support review.|
|8|Add a new biller|A new adapter/configuration can be injected without editing existing modules.|



The eight scenarios are represented in `tests/integration/hard-cases.test.js` . Their presence proves that test cases are defined, not that the integration suite passed. TDD chronology for three features should be substantiated with genuine red/green/refactor commits from Git history. 

PAYLINK | PHASE 2 FINAL REPORT 

7 

## **7. CI/CD and Deployment** 

The GitHub Actions workflow runs on pushes and pull requests. It checks out the repository, installs the configured Node.js version, installs locked dependencies with `npm ci` , and runs the unit-test coverage gate. A successful workflow run was observed on the final-project branch on 18 December 2026. 

The inspected workflow is narrower than the complete pipeline described in the assignment. It runs the unit coverage gate; it does not itself demonstrate a full lint, integration-test, container-image build, local deployment, health-check and rollback sequence. Those stages remain deployment-readiness work. 

### **Local deployment topology** 

Docker Compose defines the PayLink application, SQL Server, RabbitMQ, mock billers (ElectroCo, AquaCo, TopUpNet and NetCo), and mock SMS/push providers. The app reaches services through Compose service names. SQL Server uses a persistent volume and health check; RabbitMQ has a diagnostic health check. Environment variables supply database credentials and provider URLs. 

### **Operational procedure** 

- Configure the database password in the environment file; do not commit secrets. 

- Build and start the stack with Docker Compose; confirm container health and the application health endpoint. 

- Apply Knex migrations before exercising payment routes. 

- Run unit tests and, in the isolated test stack, API/database and hard-case integration tests. 

- For rollback, redeploy the previously verified image/tag. Apply a database rollback only when its down migration is safe and 

- compatible with retained data. 

The Compose configuration and rollback approach are documented, but the evidence reviewed does not establish that a full local deployment, health check and rollback were executed end-to-end on the submission host. 

PAYLINK | PHASE 2 FINAL REPORT 

8 

## **8. Architecture Decisions and Change Readiness** 

The following decision summaries reflect the implementation's architecture choices and alternatives. The accepted decisions should be retained as versioned records in `docs/adr/` . 

### **ADR 1 — Modular monolith** 

**Chosen:** layered modular monolith. **Alternative:** independently deployed microservices. The monolith keeps transactions and local development simple. Microservices offer independent scaling but add network failure modes, distributed transactions and operational overhead. Clear module boundaries within one deployable application are the lower-complexity choice at this project scale. 

### **ADR 2 — SQL Server and Knex migrations** 

**Chosen:** SQL Server with versioned Knex migrations. **Alternative:** a document database or manually managed schema changes. Relational constraints, transactions and decimal columns fit wallets, payments, ledger entries and settlement records. Migrations make schema evolution repeatable; the trade-off is migration ordering and database-specific SQL behaviour. 

### **ADR 3 — Biller adapter boundary** 

**Chosen:** provider adapters selected through a factory. **Alternative:** provider-specific branches inside payment services. Adapters isolate REST, SOAP-style and batch behaviour, improving modifiability and testability. The trade-off is maintaining a stable interface and carefully mapping provider errors. 

### **Quality analysis** 

|**ATTRIBUTE**|**DESIGN RESPONSE**|**MEASUREMENT / LIMITATION**|
|---|---|---|
|Correctness|Idempotency, state transitions, holds, ledger and SQL<br>constraints.|Run concurrency/duplicate integration tests against SQL<br>Server.|
|Performance|Indexed lookups and provider-specific timeouts.|100 TPS for one minute has not been benchmarked.|
|Availability|Adapters isolate biller failures; UNKNOWN protects<br>uncertain outcomes.|Production failover/circuit breaking not demonstrated.|
|Modifiability|Adapter/factory boundaries isolate biller differences.|Verify with a complete new-provider test.|
|Auditability|Ledger, payment events and audit records retain history.|Verify every money movement/admin action is audited.|



## **9. AI-Assisted Development and Lessons** 

AI assistance was used for code review, endpoint inventory, test strategy, documentation and architecture discussion. Generated suggestions were checked against the assignment brief and repository code before adoption. The most effective approach was to provide the relevant file, expected behaviour and exact constraints, then compare the proposal with existing interfaces. 

### **Key lessons** 

- Generated endpoint lists must be reconciled with route declarations; plausible route names are not proof that a route exists. 

- Financial code requires decimal-safe arithmetic and explicit state handling. 

- A timeout is an unknown outcome, not automatically a failure; releasing funds too early can create double-payment risk. 

- Patterns should address real variation points. Unnecessary abstraction increases complexity. 

- Coverage percentages need a clear scope; high coverage over a subset is not whole-project coverage. 

- When an external contract is incomplete, field names and signing algorithms must not be invented. 

## **10. Conclusion** 

PayLink establishes a modular backend for wallet-based bill payment with provider-specific integration boundaries, fee strategies, payment-state validation, idempotency, SQL Server persistence, a terminal client and automated unit testing. The reported unit suite passes with coverage above the assignment's 70% threshold for the measured scope. The codebase also includes the eight hard-case integration test definitions and a Docker Compose environment. 

Remaining verification includes the full integration suite, Git-based TDD chronology, complete pipeline stages, local deployment and rollback, and the ElectroCo v2 contract change. These checks are especially important because the system handles money and depends on asynchronous external providers. 

PAYLINK | PHASE 2 FINAL REPORT 

9 

