const crypto = require('crypto');

// Stable object-key ordering prevents logically identical JSON objects hashing differently.
const stableStringify = (value) => {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    if (value && typeof value === 'object') {
        return `{${Object.keys(value).sort().map((key) =>
            `${JSON.stringify(key)}:${stableStringify(value[key])}`
        ).join(',')}}`;
    }
    return JSON.stringify(value);
};

const hashRequest = (payload) =>
    crypto.createHash('sha256').update(stableStringify(payload)).digest('hex');

const getIdempotencyKey = (req) =>
    req.get('Idempotency-Key') || req.body.idempotencyKey || null;

const isDuplicateKeyError = (error) => Boolean(error && (
    error.number === 2601 || error.number === 2627 ||
    (error.code === 'EREQUEST' && /duplicate|unique/i.test(error.message || ''))
));

module.exports = { stableStringify, hashRequest, getIdempotencyKey, isDuplicateKeyError };
