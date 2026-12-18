# Pattern Note - Factory

## Problem
IntegrationService needs to obtain the correct adapter from a biller code without constructing provider classes or containing a long set of provider-specific conditionals.

## Code before the pattern
A simple alternative is to instantiate adapters directly inside each orchestration branch, for example `if (billerCode === 'ELECTROCO') ...`. That couples orchestration to concrete adapter classes and makes the selection logic harder to test. This is an explanatory comparison; the source archive does not include a historical pre-factory revision.

## AI refactoring prompt (reconstructed for documentation)
"Create a small BillerAdapterFactory for PayLink. It should normalize biller codes, register the ElectroCo, AquaCo, TopUpNet, and NetCo adapters, allow adapter instances to be injected in tests, and return a clear client error for unknown biller codes. Keep HTTP and protocol logic out of the factory."

## AI answer summary
The factory maps normalized biller codes to adapter instances and exposes `getAdapter(code)`. Optional adapter injection allows tests or alternate configurations to supply an adapter without changing the integration service.

## Critique
The factory should only select an adapter; it should not perform network requests or decide payment outcomes. Code aliases such as `TESTELECTRO` should be deliberate and documented. A new biller still requires registration/configuration in the factory, so the claim is not that adding a biller changes literally one source file in every case; the requirement is that business modules remain unchanged.

## Final implementation
- Factory: `Modules/Biller Integration/factories/BillerAdapterFactory.js`
- Composition: `Modules/Biller Integration/index.js`
- Consumer: `Modules/Biller Integration/services/integration.service.js`

`getAdapter()` normalizes the supplied code, returns the registered adapter, and throws a 400-status error for an unregistered biller. Constructor options allow adapter instances to be injected.

## Verification
`tests/unit/billerAdapterFactory.test.js` verifies adapter selection, code normalization, injection, and unknown-code handling. The factory unit tests passed in the recorded 129-test unit run.
