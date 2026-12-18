# Pattern Note - Adapter

## Problem
PayLink must communicate with billers that use different protocols and payload conventions. ElectroCo and TopUpNet use REST/JSON, AquaCo uses SOAP-style XML, and NetCo uses daily CSV batches. Payment Processing should not need to understand each external protocol.

## Code before the pattern
A direct-integration approach would place biller-specific URLs, headers, XML/JSON parsing, and result mapping inside the payment orchestration service. Adding or changing a biller would then require changing orchestration code and could spread protocol details across modules. This is the design problem the adapter boundary avoids; this description is a comparison, not a claim that a historical pre-pattern version exists in the supplied archive.

## AI refactoring prompt (reconstructed for documentation)
"Review the PayLink Biller Integration module. Define a common biller adapter interface for inquiry, payment, and payment-status lookup. Keep ElectroCo, AquaCo, TopUpNet, and NetCo protocol details inside their own adapters. Normalize provider responses into shared SUCCESS, FAILED, PENDING, or UNKNOWN outcomes. Do not move biller-specific field names or transport details into Payment Processing."

## AI answer summary
The adapter design provides a common `BillerAdapter` base class and separate adapter implementations. IntegrationService obtains the appropriate adapter and calls the common operations; each implementation handles its provider-specific protocol and maps the response to PayLink's internal result shape.

## Critique
The adapter boundary is useful, but it does not by itself guarantee that a new biller requires only one file. The factory registration and configuration may also need a change. NetCo is not a live inquiry biller, so the common method must reject unsupported live inquiry rather than pretending the batch provider offers it. Timeouts and ambiguous provider responses must become UNKNOWN, not a false success or immediate refund.

## Final implementation
- Interface/base class: `Modules/Biller Integration/adapters/BillerAdapter.js`
- Implementations: `ElectroCoAdapter.js`, `AquaCoAdapter.js`, `TopUpNetAdapter.js`, `NetCoAdapter.js`
- Orchestration: `Modules/Biller Integration/services/integration.service.js`
- Factory registration: `Modules/Biller Integration/factories/BillerAdapterFactory.js`

The adapter layer isolates the external request format and maps provider results into the internal payment outcome model. `NetCoAdapter.inquire()` rejects live inquiry because NetCo is batch-only. The current ElectroCo adapter remains API v1; see `docs/change-requests/electroco-v2.md`.

## Verification
Unit coverage includes adapter HTTP flows, response mapping, and factory selection. Docker-based mock-biller integration tests are present but were not executed in this environment.
