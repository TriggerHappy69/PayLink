# PayLink CLI Client

A terminal-based client for the existing PayLink REST API. It calls the backend over HTTP and does not connect to SQL Server or duplicate business logic.

## Requirements
- Node.js 18 or newer (uses native `fetch`).
- PayLink backend and its dependencies running.

## Run
From the project root:

```bash
npm run cli
```

Or directly:

```bash
node cli/index.js
```

Default API URL: `http://localhost:5000`.

To use another API URL:

**PowerShell**
```powershell
$env:PAYLINK_API_URL = "http://localhost:5000"
npm run cli
```

**Linux/macOS**
```bash
PAYLINK_API_URL=http://localhost:5000 npm run cli
```

## Features
- Accounts & Wallet: register, list/read/update customers, verification upgrade, wallet summary, top-up.
- Biller Catalog: browse and manage billers, services, fee rules, promotions, and daily limits.
- Payment Processing: inquiry, create payment with Idempotency-Key, status lookup, and development-only test routes.
- Biller Integration: adapter inquiry/dispatch, TopUpNet callback, NetCo batch submission/results.
- Fees & Commission: calculate fees, view rules, inspect/credit commissions.
- Notifications: view payment notification delivery records.
- Reconciliation: import settlement files, list files, run reconciliation, view reports, review differences.

For JSON request bodies, the CLI prompts for a JSON object and sends it unchanged to the corresponding backend endpoint. Required fields and business validation remain in the backend.
