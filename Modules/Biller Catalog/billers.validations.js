const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim().length > 0;
}

function isValidUUID(value) {
    return typeof value === 'string' && UUID_REGEX.test(value);
}

function isValidAmount(value) {
    if (value === undefined || value === null || value === '') {
        return false;
    }

    return (
        /^\d+(\.\d{1,2})?$/.test(String(value)) &&
        Number.isFinite(Number(value)) &&
        Number(value) >= 0
    );
}

function validateActor(actorId) {
    if (!isValidUUID(actorId)) {
        return 'A valid admin actorId is required.';
    }

    return null;
}

// --------------------------------------------------
// BILLER VALIDATION
// --------------------------------------------------

function validateCreateBiller(data) {
    const errors = [];

    if (!isNonEmptyString(data.code)) {
        errors.push('Biller code is required.');
    } else if (data.code.trim().length > 50) {
        errors.push('Biller code cannot exceed 50 characters.');
    }

    if (!isNonEmptyString(data.name)) {
        errors.push('Biller name is required.');
    } else if (data.name.trim().length > 150) {
        errors.push('Biller name cannot exceed 150 characters.');
    }

    if (!isNonEmptyString(data.service_type)) {
        errors.push('Service type is required.');
    } else if (data.service_type.trim().length > 80) {
        errors.push('Service type cannot exceed 80 characters.');
    }

    if (!isNonEmptyString(data.adapter_code)) {
        errors.push('Adapter code is required.');
    } else if (data.adapter_code.trim().length > 80) {
        errors.push('Adapter code cannot exceed 80 characters.');
    }

    return errors;
}

function validateUpdateBiller(data) {
    const errors = [];

    const allowedFields = [
        'code',
        'name',
        'service_type',
        'adapter_code',
        'active'
    ];

    const fields = Object.keys(data);

    if (fields.length === 0) {
        errors.push('At least one field must be provided.');
    }

    for (const field of fields) {
        if (!allowedFields.includes(field)) {
            errors.push(`Field "${field}" cannot be updated.`);
        }
    }

    if (data.code !== undefined &&
        (!isNonEmptyString(data.code) || data.code.trim().length > 50)) {
        errors.push('Invalid biller code.');
    }

    if (data.name !== undefined &&
        (!isNonEmptyString(data.name) || data.name.trim().length > 150)) {
        errors.push('Invalid biller name.');
    }

    if (data.service_type !== undefined &&
        (!isNonEmptyString(data.service_type) ||
            data.service_type.trim().length > 80)) {
        errors.push('Invalid service type.');
    }

    if (data.adapter_code !== undefined &&
        (!isNonEmptyString(data.adapter_code) ||
            data.adapter_code.trim().length > 80)) {
        errors.push('Invalid adapter code.');
    }

    if (data.active !== undefined && typeof data.active !== 'boolean') {
        errors.push('Active must be true or false.');
    }

    return errors;
}

// --------------------------------------------------
// SERVICE VALIDATION
// --------------------------------------------------

function validateInputFields(inputFields) {
    const errors = [];

    if (inputFields === undefined) {
        return errors;
    }

    if (!Array.isArray(inputFields)) {
        return ['Input fields must be an array.'];
    }

    inputFields.forEach((field, index) => {
        if (!isNonEmptyString(field.name)) {
            errors.push(`Input field ${index + 1}: name is required.`);
        }

        if (!isNonEmptyString(field.label)) {
            errors.push(`Input field ${index + 1}: label is required.`);
        }

        if (field.name && field.name.length > 80) {
            errors.push(`Input field ${index + 1}: name is too long.`);
        }

        if (field.label && field.label.length > 150) {
            errors.push(`Input field ${index + 1}: label is too long.`);
        }

        if (
            field.validation_regex !== undefined &&
            field.validation_regex !== null &&
            typeof field.validation_regex !== 'string'
        ) {
            errors.push(`Input field ${index + 1}: invalid validation regex.`);
        }

        if (
            field.required !== undefined &&
            typeof field.required !== 'boolean'
        ) {
            errors.push(`Input field ${index + 1}: required must be true or false.`);
        }
    });

    return errors;
}

function validateCreateService(data) {
    const errors = [];

    if (!isNonEmptyString(data.name)) {
        errors.push('Service name is required.');
    }

    if (!isValidAmount(data.min_amount)) {
        errors.push('Minimum amount must be a valid non-negative decimal.');
    }

    if (!isValidAmount(data.max_amount)) {
        errors.push('Maximum amount must be a valid non-negative decimal.');
    }

    if (
        isValidAmount(data.min_amount) &&
        isValidAmount(data.max_amount) &&
        Number(data.max_amount) < Number(data.min_amount)
    ) {
        errors.push('Maximum amount must be greater than or equal to minimum amount.');
    }

    if (
        data.fee_rule_id !== undefined &&
        data.fee_rule_id !== null &&
        !isValidUUID(data.fee_rule_id)
    ) {
        errors.push('Invalid fee rule ID.');
    }

    if (
        data.active !== undefined &&
        typeof data.active !== 'boolean'
    ) {
        errors.push('Active must be true or false.');
    }

    errors.push(...validateInputFields(data.input_fields));

    return errors;
}

function validateUpdateService(data) {
    const errors = [];

    const allowedFields = [
        'name',
        'min_amount',
        'max_amount',
        'fee_rule_id',
        'active'
    ];

    const fields = Object.keys(data);

    if (fields.length === 0) {
        errors.push('At least one field must be provided.');
    }

    for (const field of fields) {
        if (!allowedFields.includes(field)) {
            errors.push(`Field "${field}" cannot be updated.`);
        }
    }

    if (data.name !== undefined && !isNonEmptyString(data.name)) {
        errors.push('Invalid service name.');
    }

    if (data.min_amount !== undefined && !isValidAmount(data.min_amount)) {
        errors.push('Invalid minimum amount.');
    }

    if (data.max_amount !== undefined && !isValidAmount(data.max_amount)) {
        errors.push('Invalid maximum amount.');
    }

    if (
        data.fee_rule_id !== undefined &&
        data.fee_rule_id !== null &&
        !isValidUUID(data.fee_rule_id)
    ) {
        errors.push('Invalid fee rule ID.');
    }

    if (data.active !== undefined && typeof data.active !== 'boolean') {
        errors.push('Active must be true or false.');
    }

    if (
        data.min_amount !== undefined &&
        data.max_amount !== undefined &&
        Number(data.max_amount) < Number(data.min_amount)
    ) {
        errors.push('Maximum amount must be greater than or equal to minimum amount.');
    }

    return errors;
}

// --------------------------------------------------
// FEE RULE VALIDATION
// --------------------------------------------------

function validateFeeRule(data) {
    const errors = [];
    const allowedTypes = ['FIXED', 'PERCENTAGE', 'TIERED'];

    if (!allowedTypes.includes(data.rule_type)) {
        return ['Rule type must be FIXED, PERCENTAGE, or TIERED.'];
    }

    if (data.rule_type === 'FIXED') {
        if (!isValidAmount(data.fixed_amount)) {
            errors.push('A valid fixed amount is required.');
        }
    }

    if (data.rule_type === 'PERCENTAGE') {
        const percentage = Number(data.percentage);

        if (
            data.percentage === undefined ||
            !Number.isFinite(percentage) ||
            percentage < 0 ||
            percentage > 100
        ) {
            errors.push('Percentage must be between 0 and 100.');
        }

        if (
            data.minimum_fee !== undefined &&
            data.minimum_fee !== null &&
            !isValidAmount(data.minimum_fee)
        ) {
            errors.push('Minimum fee must be a valid amount.');
        }
    }

    if (data.rule_type === 'TIERED') {
        if (!isValidAmount(data.threshold)) {
            errors.push('A valid threshold is required.');
        }

        if (!isValidAmount(data.low_fee)) {
            errors.push('A valid low fee is required.');
        }

        if (!isValidAmount(data.high_fee)) {
            errors.push('A valid high fee is required.');
        }
    }

    return errors;
}

// --------------------------------------------------
// PROMOTION VALIDATION
// --------------------------------------------------

function isValidDateString(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00Z`);

    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
}

function validatePromotion(data) {
    const errors = [];

    if (!isValidDateString(data.start_date)) {
        errors.push('A valid start date (YYYY-MM-DD) is required.');
    }

    if (!isValidDateString(data.end_date)) {
        errors.push('A valid end date (YYYY-MM-DD) is required.');
    }

    if (
        isValidDateString(data.start_date) &&
        isValidDateString(data.end_date) &&
        data.end_date < data.start_date
    ) {
        errors.push('End date cannot be before start date.');
    }

    return errors;
}

// --------------------------------------------------
// DAILY LIMIT VALIDATION
// --------------------------------------------------

function validateDailyLimit(data) {
    const errors = [];
    const allowedLevels = ['BASIC', 'VERIFIED'];

    if (!allowedLevels.includes(data.verification_level)) {
        errors.push('Verification level must be BASIC or VERIFIED.');
    }

    if (
        data.daily_limit === undefined ||
        data.daily_limit === null ||
        !/^\d+(\.\d{1,2})?$/.test(String(data.daily_limit)) ||
        !Number.isFinite(Number(data.daily_limit)) ||
        Number(data.daily_limit) <= 0
    ) {
        errors.push('Daily limit must be a positive decimal with up to 2 decimal places.');
    }

    return errors;
}

module.exports = {
    isValidUUID,
    validateActor,

    validateCreateBiller,
    validateUpdateBiller,

    validateCreateService,
    validateUpdateService,

    validateFeeRule,
    validatePromotion,
    validateDailyLimit
};