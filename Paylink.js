
const express = require('express');
const knex = require('knex');

const app = express();
app.use(express.json());

// Connect to SQL Server through Knex
const db = knex(require('./knexfile').development);

// Connect Accounts Module to the existing database connection
const accountsService = require('./Modules/Accounts and Wallets/accounts.service');

accountsService.setDatabase(db);

// Import and register Accounts routes
const accountsRoutes = require('./Modules/Accounts and Wallets/accounts.routes');

app.use('/api/accounts', accountsRoutes);

console.log('Module 1 - Accounts and Wallets loaded successfully');

// Biller Catalog Module
const billersService = require('./Modules/Biller Catalog/billers.service');
billersService.setDatabase(db);

const billersRoutes = require('./Modules/Biller Catalog/billers.routes');
app.use('/api/billers', billersRoutes);

console.log('Module 2 - Biller Catalog loaded successfully');

// MODULE 3: PAYMENT PROCESSING
const paymentsService = require('./Modules/Payment Processing/payments.service');

// Use the SAME shared database connection
paymentsService.setDatabase(db);

// Register Module 3 API routes
app.use(
    '/api/payments',
    require('./Modules/Payment Processing/payments.routes')
);

console.log('Module 3 - Payment Processing loaded successfully');

// MODULE 4: BILLER INTEGRATION
const createBillerIntegration = require('./Modules/Biller Integration');

const billerIntegration = createBillerIntegration({
    db,
    paymentService: paymentsService,
    startRetryWorker: false
});

// NetCo demo scheduler: submit one CSV batch every configured interval, then
// poll the settlement endpoint until the mock/provider makes the result file ready.
const NETCO_BATCH_INTERVAL_MS = Math.max(10_000, Number(process.env.NETCO_BATCH_INTERVAL_MS || 120_000));
const NETCO_RESULT_POLL_MS = Math.max(2_000, Number(process.env.NETCO_RESULT_POLL_MS || 5_000));
const NETCO_RESULT_POLL_TIMEOUT_MS = Math.max(30_000, Number(process.env.NETCO_RESULT_POLL_TIMEOUT_MS || 120_000));
let netcoBatchInProgress = false;

async function runNetCoBatchCycle() {
    if (netcoBatchInProgress) return;
    netcoBatchInProgress = true;
    try {
        // First resume any batch left in SUBMITTED/PROCESSING by a previous process.
        const outstanding = await billerIntegration.service.listOutstandingNetCoBatches();
        for (const existingBatch of outstanding) {
            const deadline = Date.now() + NETCO_RESULT_POLL_TIMEOUT_MS;
            while (Date.now() < deadline) {
                const result = await billerIntegration.service.processNetCoResults(existingBatch.batch_reference);
                if (result.ready) {
                    console.log(`[NetCo Scheduler] Recovered settlement ${existingBatch.batch_reference}: ${result.processedCount} result(s)`);
                    break;
                }
                await new Promise(resolve => setTimeout(resolve, NETCO_RESULT_POLL_MS));
            }
        }

        const pending = await billerIntegration.service.listPendingNetCoPayments();
        if (!pending.length) return;

        const batch = await billerIntegration.service.submitNetCoBatch();
        console.log(`[NetCo Scheduler] Submitted ${batch.paymentReferences.length} payment(s) in ${batch.batchReference}`);

        const deadline = Date.now() + NETCO_RESULT_POLL_TIMEOUT_MS;
        while (Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, NETCO_RESULT_POLL_MS));
            const result = await billerIntegration.service.processNetCoResults(batch.batchReference);
            if (result.ready) {
                console.log(`[NetCo Scheduler] Settlement processed for ${batch.batchReference}: ${result.processedCount} result(s)`);
                return;
            }
        }
        console.warn(`[NetCo Scheduler] Settlement for ${batch.batchReference} is not ready yet; it remains persisted for automatic recovery.`);
    } catch (error) {
        console.error(`[NetCo Scheduler] Cycle failed: ${error.message}`);
    } finally {
        netcoBatchInProgress = false;
    }
}

function startNetCoScheduler() {
    console.log(`[NetCo Scheduler] Enabled. Batch interval: ${NETCO_BATCH_INTERVAL_MS}ms; result polling: ${NETCO_RESULT_POLL_MS}ms`);
    setInterval(runNetCoBatchCycle, NETCO_BATCH_INTERVAL_MS);
}

app.use('/api/integration', billerIntegration.router);

console.log('Module 4 - Biller Integration loaded successfully');

// MODULE 5: FEES AND COMMISSION

const feesService = require('./Modules/Fees and Commission/fee.service');
const commissionService = require('./Modules/Fees and Commission/commission.service');

// Use the SAME shared database connection
feesService.setDatabase(db);
commissionService.setDatabase(db);

// Register Module 5 API routes
const feesRoutes = require('./Modules/Fees and Commission/fees.routes');

app.use('/api/fees', feesRoutes);

console.log('Module 5 - Fees and Commission loaded successfully');

// MODULE 6: NOTIFICATIONS

const notificationsService = require('./Modules/Notifications/notifications.service');

// Use the SAME shared database connection
notificationsService.setDatabase(db);
paymentsService.setNotificationService(notificationsService);

// Register Module 6 API routes
const notificationsRoutes = require('./Modules/Notifications/notifications.routes');

app.use('/api/notifications', notificationsRoutes);

console.log('Module 6 - Notifications loaded successfully');

// MODULE 7: RECONCILIATION

const createReconciliationModule = require('./Modules/Reconciliation');

const reconciliationModule = createReconciliationModule({
    db,
    paymentService: paymentsService
});

app.use('/api/reconciliation', reconciliationModule.router);

console.log('Module 7 - Reconciliation loaded successfully');

// Start server after establishing database connection
async function startServer() {
    for (let attempt = 1; attempt <= 10; attempt++) {
        try {
            await db.raw('SELECT 1');

            console.log('Database connected successfully!');

            // The isolated integration-test stack starts with an empty database.
            // Apply pending migrations before exposing the API to integration tests.
            if (process.env.NODE_ENV === 'test') {
                const [batchNo, migrations] = await db.migrate.latest();
                console.log(
                    migrations.length
                        ? `Database migrations completed (batch ${batchNo}): ${migrations.join(', ')}`
                        : 'Database schema is already up to date.'
                );
            }

            // Start background workers only after the database schema is ready.
            billerIntegration.retryService.start();

            app.listen(5000, () => {
                console.log('Program is running on port 5000');
                if (process.env.NETCO_SCHEDULER_ENABLED !== 'false') startNetCoScheduler();
            });

            return;

        } catch (error) {
            console.log(
                `Database connection attempt ${attempt}/10 failed: ${error.message}`
            );

            if (attempt < 10) {
                await new Promise(resolve => setTimeout(resolve, 3000));
            }
        }
    }

    console.error('Could not connect to the database after 10 attempts.');
    await db.destroy();
    process.exit(1);
}

// Temporary endpoint to test database queries
app.get('/test-db', async (req, res) => {
    try {
        const users = await db('users').select('*');

        res.json({
            connected: true,
            totalUsers: users.length,
            users: users
        });

    } catch (error) {
        res.status(500).json({
            connected: false,
            error: error.message
        });
    }
});

startServer();