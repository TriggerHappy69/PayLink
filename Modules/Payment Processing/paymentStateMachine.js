const TRANSITIONS = Object.freeze({
    INITIATED: ['FUNDS_HELD', 'REJECTED'],
    FUNDS_HELD: ['SENT_TO_BILLER', 'FAILED'],
    SENT_TO_BILLER: ['COMPLETED', 'FAILED', 'UNKNOWN'],
    // UNKNOWN can only be resolved by a definitive biller response or reconciliation.
    UNKNOWN: ['COMPLETED', 'FAILED'],
    FAILED: ['REFUNDED'],
    COMPLETED: [],
    REJECTED: [],
    REFUNDED: []
});

const canTransition = (fromStatus, toStatus) =>
    Boolean(TRANSITIONS[fromStatus]?.includes(toStatus));

const assertTransition = (fromStatus, toStatus) => {
    if (!canTransition(fromStatus, toStatus)) {
        const error = new Error(`Invalid payment transition: ${fromStatus} -> ${toStatus}`);
        error.statusCode = 409;
        throw error;
    }
};

module.exports = { TRANSITIONS, canTransition, assertTransition };
