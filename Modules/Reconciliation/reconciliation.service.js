const crypto = require('crypto');


module.exports = ({ db, paymentService, eventBus }) => {
    if (!db) throw new Error('Reconciliation requires the shared database connection');
    if (!paymentService) throw new Error('Reconciliation requires Payment Processing service');

    // Adapter: normalize external biller column names into one internal shape.
    const normalizeSettlementRecord = (record = {}) => ({
        paymentReference: record.paymentReference || record.payment_reference || record.reference || null,
        billerReference: record.billerReference || record.biller_reference || null,
        amount: String(record.amount ?? '').trim(),
        status: String(record.status || record.biller_status || '').trim().toUpperCase()
    });

    // CSV parser supports quoted values and escaped double quotes.
    const parseCsvRows = (content) => {
        if (typeof content !== 'string' || !content.trim()) {
            throw Object.assign(new Error('CSV content must be a non-empty string'), { statusCode: 400 });
        }
        const rows = [];
        let row = [], field = '', quoted = false;
        for (let i = 0; i < content.length; i++) {
            const char = content[i];
            if (char === '"') {
                if (quoted && content[i + 1] === '"') { field += '"'; i++; }
                else quoted = !quoted;
            } else if (char === ',' && !quoted) {
                row.push(field.trim()); field = '';
            } else if ((char === '\n' || char === '\r') && !quoted) {
                if (char === '\r' && content[i + 1] === '\n') i++;
                row.push(field.trim()); field = '';
                if (row.some(value => value !== '')) rows.push(row);
                row = [];
            } else field += char;
        }
        if (quoted) throw Object.assign(new Error('CSV contains an unclosed quoted field'), { statusCode: 400 });
        row.push(field.trim());
        if (row.some(value => value !== '')) rows.push(row);
        if (rows.length < 2) throw Object.assign(new Error('CSV must contain a header and at least one record'), { statusCode: 400 });

        const headers = rows.shift().map(value => value.toLowerCase());
        if (new Set(headers).size !== headers.length) throw Object.assign(new Error('CSV contains duplicate column names'), { statusCode: 400 });
        if (!headers.includes('amount')) throw Object.assign(new Error('CSV must contain an amount column'), { statusCode: 400 });
        return rows.map((values, index) => {
            if (values.length !== headers.length) throw Object.assign(new Error(`Invalid CSV column count on row ${index + 2}`), { statusCode: 400 });
            return Object.fromEntries(headers.map((header, i) => [header, values[i]]));
        });
    };

    // Factory: choose the parser based on the declared settlement format.
    const parseSettlementContent = (format, content) => {
        switch (String(format || '').toUpperCase()) {
            case 'JSON': {
                let parsed = content;
                if (typeof content === 'string') {
                    try { parsed = JSON.parse(content); }
                    catch { throw Object.assign(new Error('Settlement content is not valid JSON'), { statusCode: 400 }); }
                }
                const records = Array.isArray(parsed) ? parsed : parsed && parsed.records;
                if (!Array.isArray(records)) throw Object.assign(new Error('JSON settlement must contain a records array'), { statusCode: 400 });
                return records;
            }
            case 'CSV': return parseCsvRows(content);
            default: throw Object.assign(new Error('Unsupported settlement format'), { statusCode: 400 });
        }
    };

    const createError = (message, statusCode = 400) =>
        Object.assign(new Error(message), { statusCode });

    const toCents = (value) => {
        const text = String(value);
        if (!/^\d{1,12}(\.\d{1,2})?$/.test(text)) {
            throw createError(`Invalid monetary amount: ${text}`);
        }
        const [whole, fraction = ''] = text.split('.');
        return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
    };

    const normalizeStatus = (status) =>
        ['PAID', 'SUCCESS', 'COMPLETED'].includes(String(status).toUpperCase())
            ? 'PAID'
            : 'FAILED';

    const validateRecords = (records) => {
        if (!Array.isArray(records) || records.length === 0) {
            throw createError('Settlement file contains no records');
        }

        return records.map((record, index) => {
            const normalized = normalizeSettlementRecord(record);

            if (!normalized.paymentReference && !normalized.billerReference) {
                throw createError(`Record ${index + 1}: paymentReference or billerReference is required`);
            }

            toCents(normalized.amount);

            if (!['PAID', 'SUCCESS', 'COMPLETED', 'FAILED', 'REJECTED'].includes(normalized.status)) {
                throw createError(`Record ${index + 1}: unsupported status "${normalized.status}"`);
            }

            return normalized;
        });
    };

    const writeAudit = async (trx, action, entityId, reason) => {
        await trx('audit_log').insert({
            id: crypto.randomUUID(),
            actor_id: null,
            action,
            entity_type: 'RECONCILIATION',
            entity_id: entityId,
            reason
        });
    };

    const importSettlementFile = async ({
        billerCode, settlementDate, fileName, format, content
    }) => {
        const biller = await db('billers').where({ code: billerCode }).first();
        if (!biller) throw createError('Biller not found', 404);

        const records = validateRecords(parseSettlementContent(format, content));

        // Existing schema has no file hash column. Use biller/date/file name for duplicate protection.
        const existing = await db('settlement_files')
            .where({
                biller_id: biller.id,
                settlement_date: settlementDate,
                file_name: fileName
            })
            .first();

        if (existing) {
            return {
                duplicate: true,
                fileId: existing.id,
                message: 'This settlement file has already been imported'
            };
        }

        const fileId = crypto.randomUUID();

        try {
            await db.transaction(async trx => {
                await trx('settlement_files').insert({
                    id: fileId,
                    biller_id: biller.id,
                    settlement_date: settlementDate,
                    file_name: fileName
                });

                for (const record of records) {
                let payment = null;

                if (record.paymentReference) {
                    payment = await trx('payments')
                        .where({ reference: record.paymentReference })
                        .first();
                }

                if (!payment && record.billerReference) {
                    payment = await trx('payments')
                        .where({ biller_reference: record.billerReference })
                        .first();
                }

                if (payment) {
                    const belongsToBiller = await trx('biller_services')
                        .where({ id: payment.service_id, biller_id: biller.id })
                        .first();
                    if (!belongsToBiller) payment = null;
                }

                await trx('settlement_records').insert({
                    id: crypto.randomUUID(),
                    settlement_file_id: fileId,
                    payment_id: payment ? payment.id : null,
                    biller_reference: record.billerReference,
                    amount: record.amount,
                    biller_status: record.status
                });
            }

                await writeAudit(
                    trx,
                    'SETTLEMENT_FILE_IMPORTED',
                    fileId,
                    `Imported ${fileName} with ${records.length} records`
                );
            });
        } catch (error) {
            // A unique database index closes the race between concurrent imports.
            // If another request inserted the same file first, return its file ID.
            const racedImport = await db('settlement_files')
                .where({
                    biller_id: biller.id,
                    settlement_date: settlementDate,
                    file_name: fileName
                })
                .first();

            if (racedImport) {
                return {
                    duplicate: true,
                    fileId: racedImport.id,
                    message: 'This settlement file has already been imported'
                };
            }
            throw error;
        }

        return {
            duplicate: false,
            fileId,
            billerCode,
            settlementDate,
            totalRecords: records.length
        };
    };

    const getFiles = async () =>
        db('settlement_files')
            .join('billers', 'settlement_files.biller_id', 'billers.id')
            .select(
                'settlement_files.*',
                'billers.code as biller_code',
                'billers.name as biller_name'
            )
            .orderBy('settlement_files.received_at', 'desc');

    const comparePayment = (payment, record) => {
        const differences = [];

        if (toCents(payment.bill_amount) !== toCents(record.amount)) {
            differences.push({
                type: 'AMOUNT_MISMATCH',
                note: `PayLink bill amount ${payment.bill_amount}; biller amount ${record.amount}`
            });
        }

        const billerStatus = normalizeStatus(record.biller_status);
        const paylinkPaid = payment.status === 'COMPLETED';
        const confirmedUnknown = payment.status === 'UNKNOWN' && billerStatus === 'PAID';

        if (!confirmedUnknown && billerStatus !== (paylinkPaid ? 'PAID' : 'FAILED')) {
            differences.push({
                type: 'STATUS_MISMATCH',
                note: `PayLink status ${payment.status}; biller status ${record.biller_status}`
            });
        }

        return differences;
    };

    const runReconciliation = async (fileId, completeFile = false) => {
        const file = await db('settlement_files').where({ id: fileId }).first();
        if (!file) throw createError('Settlement file not found', 404);

        const biller = await db('billers').where({ id: file.biller_id }).first();
        const records = await db('settlement_records')
            .where({ settlement_file_id: fileId });

        const differences = [];
        const seen = new Set();
        const matchedIds = new Set();

        for (const record of records) {
            const payment = record.payment_id
                ? await db('payments').where({ id: record.payment_id }).first()
                : null;

            // A resolved PayLink payment is the strongest identity. A biller may
            // emit a different biller_reference for the same payment on a duplicate row.
            const referenceKey = payment
                ? `PAYMENT:${payment.id}`
                : record.biller_reference
                    ? `BILLER_REFERENCE:${record.biller_reference}`
                    : `SETTLEMENT_RECORD:${record.id}`;

            if (seen.has(referenceKey)) {
                differences.push({
                    paymentId: payment ? payment.id : null,
                    type: 'DUPLICATE_SETTLEMENT_RECORD',
                    note: `Duplicate settlement record for ${referenceKey}`
                });
                continue;
            }
            seen.add(referenceKey);

            if (!payment) {
                differences.push({
                    paymentId: null,
                    type: 'MISSING_IN_PAYLINK',
                    note: `Settlement record ${referenceKey} has no matching PayLink payment`
                });
                continue;
            }

            matchedIds.add(payment.id);

            for (const difference of comparePayment(payment, record)) {
                differences.push({ paymentId: payment.id, ...difference });
            }

            if (payment.status === 'UNKNOWN') {
                const result = normalizeStatus(record.biller_status) === 'PAID'
                    ? 'SUCCESS'
                    : 'FAILED';

                await paymentService.applyBillerResult(
                    payment.reference,
                    result,
                    record.biller_reference,
                    'Payment resolved by biller settlement file',
                    'RECONCILIATION'
                );
            }
        }

        const paylinkPayments = await db('payments')
            .join('biller_services', 'payments.service_id', 'biller_services.id')
            .where('biller_services.biller_id', biller.id)
            .whereRaw('CAST(payments.created_at AS DATE) = ?', [file.settlement_date])
            .whereIn('payments.status', [
                'FUNDS_HELD', 'SENT_TO_BILLER', 'COMPLETED',
                'FAILED', 'UNKNOWN', 'REFUNDED'
            ])
            .select('payments.*');

        for (const payment of paylinkPayments) {
            if (matchedIds.has(payment.id)) continue;

            differences.push({
                paymentId: payment.id,
                type: 'MISSING_IN_BILLER',
                note: `PayLink payment ${payment.reference} is absent from settlement`
            });

            if (completeFile && payment.status === 'UNKNOWN') {
                await paymentService.applyBillerResult(
                    payment.reference,
                    'FAILED',
                    payment.biller_reference,
                    'Payment absent from complete settlement file',
                    'RECONCILIATION'
                );
            }
        }

        await db.transaction(async trx => {
            // Refresh only OPEN rows. Preserve UNDER_REVIEW / RESOLVED decisions.
            await trx('reconciliation_differences')
                .where({ settlement_file_id: fileId, review_status: 'OPEN' })
                .del();

            for (const difference of differences) {
                await trx('reconciliation_differences').insert({
                    id: crypto.randomUUID(),
                    settlement_file_id: fileId,
                    payment_id: difference.paymentId,
                    difference_type: difference.type,
                    review_status: 'OPEN',
                    support_note: difference.note
                });
            }

            await writeAudit(
                trx,
                'RECONCILIATION_COMPLETED',
                fileId,
                `Reconciliation completed with ${differences.length} difference(s)`
            );
        });

        const report = {
            fileId,
            billerCode: biller.code,
            settlementDate: file.settlement_date,
            totalSettlementRecords: records.length,
            totalPaylinkPayments: paylinkPayments.length,
            matchedRecords: matchedIds.size,
            differenceCount: differences.length,
            differences
        };

        if (eventBus) {
            try {
                await eventBus.publish('reconciliation.completed', report);
            } catch (error) {
                console.error('Could not publish reconciliation.completed:', error.message);
            }
        }
        return report;
    };

    // Consume payment outcome events so Reconciliation receives the same
    // payment lifecycle updates as the other event-driven modules. The existing
    // audit_log table is used; no schema change is required.
    const handlePaymentOutcome = async (payload = {}, event = {}) => {
        if (!payload.paymentId || !['SUCCESS', 'FAILED', 'UNKNOWN'].includes(payload.outcome)) {
            throw createError('Invalid payment.outcome event payload');
        }

        await db('audit_log').insert({
            id: crypto.randomUUID(),
            actor_id: null,
            action: 'PAYMENT_OUTCOME_RECEIVED',
            entity_type: 'PAYMENT',
            entity_id: payload.paymentId,
            reason: `Reconciliation received ${payload.outcome} outcome${event.eventId ? ` (event ${event.eventId})` : ''}`
        });

        return { received: true, paymentId: payload.paymentId, outcome: payload.outcome };
    };

    const getReport = async (fileId) => {
        const file = await db('settlement_files').where({ id: fileId }).first();
        if (!file) throw createError('Settlement file not found', 404);

        const differences = await db('reconciliation_differences')
            .where({ settlement_file_id: fileId })
            .orderBy('difference_type');

        return { file, differences };
    };

    const reviewDifference = async (differenceId, { reviewStatus, note }) => {
        const existing = await db('reconciliation_differences')
            .where({ id: differenceId })
            .first();

        if (!existing) throw createError('Reconciliation difference not found', 404);

        await db.transaction(async trx => {
            await trx('reconciliation_differences')
                .where({ id: differenceId })
                .update({
                    review_status: reviewStatus,
                    support_note: note === undefined ? existing.support_note : note
                });

            await writeAudit(
                trx,
                'RECONCILIATION_DIFFERENCE_REVIEWED',
                differenceId,
                note || `Review status changed to ${reviewStatus}`
            );
        });

        return db('reconciliation_differences')
            .where({ id: differenceId })
            .first();
    };

    return {
        importSettlementFile,
        getFiles,
        runReconciliation,
        handlePaymentOutcome,
        getReport,
        reviewDifference
    };
};
