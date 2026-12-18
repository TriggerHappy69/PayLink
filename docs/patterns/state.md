# Pattern Note - State

## Problem
A payment must only move through the lifecycle transitions allowed by the project brief. Invalid transitions can create inconsistent wallet holds, duplicate charges, or incorrect refunds.

## Code before the pattern
If controllers or payment operations changed the status directly, transition rules would be duplicated across call sites. That makes it possible for different parts of the application to allow different transitions. This is a design comparison, not a recovered historical implementation.

## AI refactoring prompt (reconstructed for documentation)
"Centralize PayLink payment lifecycle rules in a state-transition component. Use the exact statuses INITIATED, FUNDS_HELD, SENT_TO_BILLER, COMPLETED, FAILED, UNKNOWN, REJECTED, and REFUNDED. Allow only transitions listed in the brief, reject invalid transitions with a conflict error, and keep the state component independent from database access."

## AI answer summary
A transition map defines the allowed next states. `canTransition()` checks a proposed transition, and `assertTransition()` throws a 409 error when the transition is not allowed. The payment service calls this guard before applying state changes.

## Critique
The transition map only validates state movement; it does not itself execute the business operation. Wallet hold release, ledger writes, audit records, and biller calls remain responsibilities of the payment service and its transaction. The mapping must remain consistent with the brief, especially the rule that UNKNOWN is not refunded automatically.

## Final implementation
- Transition map and guard: `Modules/Payment Processing/paymentStateMachine.js`
- State application: `Modules/Payment Processing/payments.service.js`
- Relevant tests: `tests/unit/paymentStateMachine.test.js`

The implementation allows `FAILED -> REFUNDED`, but not `UNKNOWN -> REFUNDED`. COMPLETED, REJECTED, and REFUNDED are terminal in the transition map.

## Verification
The payment-state-machine unit tests passed in the recorded 129-test unit run. Docker integration tests for the complete wallet/payment lifecycle remain to be executed in the isolated test stack.
