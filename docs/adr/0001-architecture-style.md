# ADR-0001: Architecture Style

- **Status:** Accepted as the current project structure
- **Date:** 2026-12-18
- **Decision owners:** PayLink project team

## Context

PayLink contains seven business modules that must coordinate tightly around wallet balances, holds, ledger entries, payment state, and biller outcomes. The project is a student-scale backend with one Node.js/Express process and a shared SQL Server database. The modules are separated by folders and public service/route interfaces, but they are not independently deployed services.

## Options considered

| Option | Benefits | Costs / risks |
|---|---|---|
| Layered modular monolith (selected) | One deployable application; easy local setup; shared Knex transaction boundary for payment and wallet operations; module boundaries keep responsibilities visible | Shared process and database create coupling; module boundaries depend on team discipline |
| Microservices from the start | Independent deployment and scaling; separate ownership boundaries | More infrastructure, network failure modes, distributed transactions, and operational overhead than this project needs |
| Hexagonal modular monolith | Strong separation of domain logic from database, HTTP, and external providers | Requires more ports/adapters and dependency inversion than the current code consistently implements |

## Decision

Use a **layered modular monolith**. Express routes define the HTTP interface, controllers translate requests and responses, services contain module operations, and biller adapters isolate external protocol differences. All modules share one Knex connection and SQL Server database.

## Consequences

- Payment, wallet, ledger, and commission work can use a single SQL transaction where required.
- The modules can be developed and tested separately, but remain deployed as one API process.
- Shared database access makes cross-module consistency easier now, while increasing schema coupling.
- Notifications and Reconciliation use asynchronous RabbitMQ event consumers for payment outcomes; this is an incremental event-driven evolution, not a full microservice split.
- The architecture should be revisited if modules need independent release cycles, scaling, or stronger data ownership.
