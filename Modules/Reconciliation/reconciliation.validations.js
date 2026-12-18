const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const badRequest = (res, message) =>
    res.status(400).json({ success: false, message });

const validateImport = (req, res, next) => {
    const { billerCode, settlementDate, fileName, format, content } = req.body || {};

    if (typeof billerCode !== 'string' || !billerCode.trim()) {
        return badRequest(res, 'billerCode is required');
    }

    if (typeof settlementDate !== 'string' || !DATE_REGEX.test(settlementDate)) {
        return badRequest(res, 'settlementDate must use YYYY-MM-DD format');
    }

    const date = new Date(`${settlementDate}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== settlementDate) {
        return badRequest(res, 'settlementDate is not a valid calendar date');
    }

    if (typeof fileName !== 'string' || !fileName.trim() || fileName.length > 255) {
        return badRequest(res, 'fileName is required and must not exceed 255 characters');
    }

    if (!['JSON', 'CSV'].includes(String(format || '').toUpperCase())) {
        return badRequest(res, 'format must be JSON or CSV');
    }

    if (
        content === undefined ||
        content === null ||
        (typeof content !== 'string' && !Array.isArray(content) && typeof content !== 'object')
    ) {
        return badRequest(res, 'content must contain settlement records');
    }

    next();
};

const validateFileId = (req, res, next) => {
    if (!UUID_REGEX.test(req.params.fileId || '')) {
        return badRequest(res, 'Invalid settlement file ID');
    }
    next();
};

const validateDifferenceId = (req, res, next) => {
    if (!UUID_REGEX.test(req.params.differenceId || '')) {
        return badRequest(res, 'Invalid difference ID');
    }
    next();
};

const validateRun = (req, res, next) => {
    if (
        req.body.completeFile !== undefined &&
        typeof req.body.completeFile !== 'boolean'
    ) {
        return badRequest(res, 'completeFile must be a boolean');
    }
    next();
};

const validateReview = (req, res, next) => {
    const { reviewStatus, note } = req.body || {};

    if (!['OPEN', 'UNDER_REVIEW', 'RESOLVED'].includes(reviewStatus)) {
        return badRequest(res, 'reviewStatus must be OPEN, UNDER_REVIEW or RESOLVED');
    }

    if (note !== undefined && (typeof note !== 'string' || note.length > 2000)) {
        return badRequest(res, 'note must be a string of at most 2000 characters');
    }

    next();
};

module.exports = {
    validateImport,
    validateFileId,
    validateDifferenceId,
    validateRun,
    validateReview
};
