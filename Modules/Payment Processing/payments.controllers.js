const service = require('./payments.service');
const { getIdempotencyKey } = require('./paymentIdempotency');

const handle = (fn) => async (req, res) => {
    try {
        const result = await fn(req);
        return res.status(result && result.httpStatus || 200).json({ success: true, ...result });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
};

const createInquiry = handle(async (req) => ({ data: await service.createInquiry(req.body) }));
const createPayment = handle(async (req) => {
    const result = await service.createPayment({ ...req.body, idempotencyKey: getIdempotencyKey(req) });
    return { httpStatus: result.replayed ? 200 : 201, replayed: result.replayed, data: result.payment,
        message: result.replayed ? 'Original payment returned; no second hold was created' : 'Funds reserved; payment awaits biller dispatch' };
});
const getPayment = handle(async (req) => ({ data: await service.getPaymentByReference(req.params.reference) }));
// Temporary development endpoint. Replace with authenticated Module 4 adapter/callback integration.
const markSentToBiller = handle(async (req) => ({ data: await service.markSentToBiller(req.params.reference) }));
const applyBillerResult = handle(async (req) => ({ data: await service.applyBillerResult(
    req.params.reference, req.body.result, req.body.billerReference || null,
    req.body.reason || null, req.body.source || 'BILLER'
) }));

module.exports = { createInquiry, createPayment, getPayment, markSentToBiller, applyBillerResult };
