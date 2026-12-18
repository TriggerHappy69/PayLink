'use strict';

const createMoneyError = (message) =>
    Object.assign(new Error(message), { statusCode: 400 });

/** Convert a non-negative decimal money string to integer piastres. */
function toPiastres(value) {
    const text = String(value).trim();
    if (!/^\d+(\.\d{1,2})?$/.test(text)) {
        throw createMoneyError('Amount must be a non-negative decimal with at most 2 places');
    }
    const [whole, fraction = ''] = text.split('.');
    return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
}

/** Convert integer piastres to a fixed two-decimal EGP string. */
function fromPiastres(value) {
    const amount = BigInt(value);
    if (amount < 0n) throw createMoneyError('Amount cannot be negative');
    return `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
}

/** Convert a percentage with up to 2 decimal places to hundredths of a percent. */
function toRateHundredths(value) {
    const text = String(value).trim();
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) {
        throw createMoneyError('Rate must be a decimal percentage with at most 2 places');
    }
    const [whole, fraction = ''] = text.split('.');
    const rate = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
    if (rate > 10000n) throw createMoneyError('Rate must be between 0 and 100');
    return rate;
}

function calculatePercentage(amountInPiastres, rateHundredths) {
    const amount = BigInt(amountInPiastres);
    const rate = BigInt(rateHundredths);
    if (amount < 0n || rate < 0n || rate > 10000n) {
        throw createMoneyError('Invalid amount or percentage rate');
    }
    // Round half up to the nearest piastre. 10000 = 100% in hundredths.
    return (amount * rate + 5000n) / 10000n;
}

function isPositiveMoney(value) {
    try {
        return toPiastres(value) > 0n;
    } catch (_) {
        return false;
    }
}

function formatMoney(value) {
    return fromPiastres(toPiastres(value));
}

module.exports = {
    toPiastres,
    fromPiastres,
    toRateHundredths,
    calculatePercentage,
    isPositiveMoney,
    formatMoney
};
