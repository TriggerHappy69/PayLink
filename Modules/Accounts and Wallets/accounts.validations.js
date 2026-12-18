const { isPositiveMoney } = require('../../utils/money');

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PHONE_REGEX = /^[0-9]{10,15}$/;
const NATIONAL_ID_REGEX = /^[0-9]{14}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const validateRegistration = (req, res, next) => {
    const { name, phone, email, nationalId } = req.body;

    if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({
            success: false,
            message: 'Customer name is required'
        });
    }

    if (!PHONE_REGEX.test(phone || '')) {
        return res.status(400).json({
            success: false,
            message: 'Phone must contain 10 to 15 digits'
        });
    }

    if (!NATIONAL_ID_REGEX.test(nationalId || '')) {
        return res.status(400).json({
            success: false,
            message: 'National ID must contain exactly 14 digits'
        });
    }

    if (email && !EMAIL_REGEX.test(email)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid email format'
        });
    }

    next();
};

const validateAgentCreation = (req, res, next) => {
    const { name, phone, email, adminId } = req.body;
    if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ success:false, message:'Agent name is required' });
    if (!PHONE_REGEX.test(phone || '')) return res.status(400).json({ success:false, message:'Phone must contain 10 to 15 digits' });
    if (email && !EMAIL_REGEX.test(email)) return res.status(400).json({ success:false, message:'Invalid email format' });
    if (!UUID_REGEX.test(adminId || '')) return res.status(400).json({ success:false, message:'A valid Admin ID is required' });
    next();
};

const validateVerification = (req, res, next) => {
    const { approvedBy, reason } = req.body;
    const { id } = req.params;

    if (!UUID_REGEX.test(id || '')) {
        return res.status(400).json({
            success: false,
            message: 'Invalid customer ID'
        });
    }

    if (!UUID_REGEX.test(approvedBy || '')) {
        return res.status(400).json({
            success: false,
            message: 'Valid approver ID is required'
        });
    }

    if (typeof reason !== 'string' || !reason.trim()) {
        return res.status(400).json({
            success: false,
            message: 'Approval reason is required'
        });
    }

    next();
};

const validateTopUp = (req, res, next) => {
    const { amount, source, agentId } = req.body;

    if (
        amount === undefined ||
        amount === null ||
        !/^\d+(\.\d{1,2})?$/.test(String(amount)) ||
        !isPositiveMoney(amount)
    ) {
        return res.status(400).json({
            success: false,
            message: 'Amount must be greater than zero with at most 2 decimal places'
        });
    }

    if (!['SIMULATED_CARD', 'AGENT_CASH'].includes(source)) {
        return res.status(400).json({
            success: false,
            message: 'Source must be SIMULATED_CARD or AGENT_CASH'
        });
    }

    if (source === 'AGENT_CASH' && !/^[0-9a-f-]{36}$/i.test(agentId || '')) {
        return res.status(400).json({
            success: false,
            message: 'A valid agent ID is required for agent cash top-up'
        });
    }

    if (source === 'SIMULATED_CARD' && agentId) {
        return res.status(400).json({
            success: false,
            message: 'Agent ID must not be provided for simulated card top-up'
        });
    }

    next();
};

const validateCustomerId = (req, res, next) => {
    if (!UUID_REGEX.test(req.params.id || '')) {
        return res.status(400).json({
            success: false,
            message: 'Invalid customer ID'
        });
    }

    next();
};

const validateUpdate = (req, res, next) => {
    const { name, phone, email } = req.body;

    if (
        name !== undefined &&
        (typeof name !== 'string' || !name.trim())
    ) {
        return res.status(400).json({
            success: false,
            message: 'Invalid customer name'
        });
    }

    if (phone !== undefined && !PHONE_REGEX.test(phone)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid phone number'
        });
    }

    if (email !== undefined && email !== null && !EMAIL_REGEX.test(email)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid email format'
        });
    }

    next();
};

module.exports = {
    validateRegistration,
    validateAgentCreation,
    validateVerification,
    validateTopUp,
    validateCustomerId,
    validateUpdate
};