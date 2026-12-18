const { isPositiveMoney } = require('../../utils/money');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5]?[0-9a-f]{3}-[89ab]?[0-9a-f]{3}-[0-9a-f]{12}$/i;
const MONEY_REGEX = /^\d{1,12}(\.\d{1,2})?$/;

const sendError = (res, message) => res.status(400).json({ success: false, message });
const validInputData = (value) => value === undefined || (
    value !== null && typeof value === 'object' && !Array.isArray(value)
);

const validateInquiry = (req, res, next) => {
    const { serviceId, billAccountRef, billAmount, inputData } = req.body || {};
    if (!UUID_REGEX.test(serviceId || '')) return sendError(res, 'Valid serviceId is required');
    if (typeof billAccountRef !== 'string' || !billAccountRef.trim() || billAccountRef.trim().length > 200) return sendError(res, 'billAccountRef is required (max 200 characters)');
    if (!MONEY_REGEX.test(String(billAmount ?? '')) || !isPositiveMoney(billAmount)) return sendError(res, 'billAmount must be positive with at most 2 decimal places');
    if (!validInputData(inputData)) return sendError(res, 'inputData must be a JSON object');
    next();
};

const validateCreatePayment = (req, res, next) => {
    const { customerId, agentId, serviceId, billAccountRef, billAmount, inputData } = req.body || {};
    if (!UUID_REGEX.test(customerId || '')) return sendError(res, 'Valid customerId is required');
    if (agentId !== undefined && agentId !== null && !UUID_REGEX.test(agentId)) return sendError(res, 'agentId must be a valid UUID');
    if (!UUID_REGEX.test(serviceId || '')) return sendError(res, 'Valid serviceId is required');
    if (typeof billAccountRef !== 'string' || !billAccountRef.trim() || billAccountRef.trim().length > 200) return sendError(res, 'billAccountRef is required (max 200 characters)');
    if (!MONEY_REGEX.test(String(billAmount ?? '')) || !isPositiveMoney(billAmount)) return sendError(res, 'billAmount must be positive with at most 2 decimal places');
    if (!validInputData(inputData)) return sendError(res, 'inputData must be a JSON object');
    const key = req.get('Idempotency-Key') || req.body.idempotencyKey;
    if (typeof key !== 'string' || !key.trim() || key.length > 200) return sendError(res, 'Idempotency-Key header (or idempotencyKey) is required (max 200 characters)');
    next();
};

const validateReference = (req, res, next) => {
    if (typeof req.params.reference !== 'string' || !req.params.reference.trim()) return sendError(res, 'Payment reference is required');
    next();
};

module.exports = { validateInquiry, validateCreatePayment, validateReference };
