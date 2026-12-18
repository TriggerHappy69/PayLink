# Pattern Note - Decorator

## Problem
A promotion may override the normal fee calculation and make the service fee zero during the active promotion period. The normal fixed, percentage, or tiered fee algorithm should not need promotion-specific branches.

## Code before the pattern
One alternative is to add promotion checks to every fee strategy. That duplicates the override rule and makes the fee algorithms responsible for a separate business concern. This is a design comparison rather than a historical source snapshot.

## AI refactoring prompt (reconstructed for documentation)
"Keep the existing PayLink fee strategy unchanged and add a small decorator that wraps a selected fee strategy. When an active promotion is present, the decorator should return a zero fee; otherwise it should delegate to the wrapped strategy. Keep the promotion lookup in the fee service and preserve the calculation result format."

## AI answer summary
The implementation wraps the selected `FeeStrategy` with `PromotionDecorator`. The decorator returns zero when a promotion object is present and delegates to the underlying strategy when there is no promotion.

## Critique
A decorator should not perform the promotion database query; that remains in the fee service. The override is currently a simple all-or-nothing zero-fee promotion. If future promotions have scope, caps, customer eligibility, or partial discounts, those rules need explicit modeling and tests rather than silently expanding the boolean check.

## Final implementation
- Decorator: `PromotionDecorator` in `Modules/Fees and Commission/fee.service.js`
- Wrapped component: selected fixed, percentage, or tiered strategy
- Promotion lookup: `findActivePromotion()`
- Composition: `calculateFee()` creates the strategy, wraps it, and calculates the fee.

## Verification
`tests/unit/feeService.test.js` verifies promotion application and normal calculation when no promotion applies. The current rule is that an active promotion found for the biller sets the fee to zero.
