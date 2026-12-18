# API endpoint inventory

The route count below is taken from the Express router declarations in the source tree. It counts module routes, not the `/health` operational endpoint.

| Module | Routes | Source |
|---|---:|---|
| Accounts and Wallets | 8 | `Modules/Accounts and Wallets/accounts.routes.js` |
| Biller Catalog | 14 | `Modules/Biller Catalog/billers.routes.js` |
| Payment Processing | 5 | `Modules/Payment Processing/payments.routes.js` |
| Biller Integration | 5 | `Modules/Biller Integration/integration.routes.js` |
| Fees and Commission | 4 | `Modules/Fees and Commission/fees.routes.js` |
| Notifications | 1 | `Modules/Notifications/notifications.routes.js` |
| Reconciliation | 5 | `Modules/Reconciliation/reconciliation.routes.js` |

**Total: 42 module routes**, plus `GET /health`.

The OpenAPI catalogue is `openapi.yaml`. Its route/path surface is complete against the inspected router files. Request and response bodies are generic where the current source has not yet been converted into fully explicit component schemas. Do not treat it as a security contract: the app currently has a demo ID/role login flow and `x-actor-id` request metadata, not a production authentication layer.
