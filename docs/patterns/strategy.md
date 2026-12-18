# Pattern Note - Strategy

## Problem
PayLink supports multiple fee calculation rules: fixed, percentage with a minimum, and tiered. The calculation algorithm depends on the fee rule configured for a biller service.

## Code before the pattern
A single fee function with nested conditionals for every rule type would make the method grow whenever a new fee policy was introduced. It would also mix rule selection with calculation details. This is a design comparison, not a claim that the archive contains an earlier implementation.

## AI refactoring prompt (reconstructed for documentation)
"Refactor PayLink fee calculation so FIXED, PERCENTAGE, and TIERED fee rules use separate strategy objects with one `calculate(amount, rule)` interface. Use exact decimal/integers for money, enforce the minimum percentage fee, and preserve the current service limits and response shape."

## AI answer summary
The fee service defines one strategy per rule type. Each strategy uses the shared money utility to convert amounts to integer piastres and calculate the fee without binary floating-point arithmetic.

## Critique
Strategies should not independently query the database or decide which service is active. Those responsibilities remain in the fee service. Percentage calculations must apply the minimum fee after computing the percentage, and tiered fees must compare against the configured threshold. Unsupported rule types must fail explicitly rather than silently defaulting to a fee.

## Final implementation
- Strategies: `FixedFeeStrategy`, `PercentageFeeStrategy`, and `TieredFeeStrategy` in `Modules/Fees and Commission/fee.service.js`
- Factory: `FeeStrategyFactory.create(ruleType)`
- Monetary arithmetic: `utils/money.js`
- Service: `calculateFee()` retrieves service/rule/promotion details and invokes the selected strategy.

## Verification
`tests/unit/feeService.test.js` exercises fixed, percentage, minimum, tiered, promotion, amount-limit, and unsupported-rule behavior. The fee-service coverage in the recorded unit run is 92.62% lines; confirm the report scope before treating it as a whole-system domain-coverage result.
