'use strict';

class BillerHttpError extends Error {
    constructor(message, options = {}) {
        super(message);
        this.name = 'BillerHttpError';
        this.code = options.code || 'BILLER_HTTP_ERROR';
        this.status = options.status || null;
        this.details = options.details || null;
        this.definitive = Boolean(options.definitive);
    }
}

async function request(url, options = {}) {
    const timeoutMs = Number(options.timeoutMs || 10000);
    const headers = { ...(options.headers || {}) };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            method: options.method || 'GET',
            headers,
            body: options.body,
            signal: controller.signal
        });
        const raw = await response.text();
        let data = raw;
        if ((response.headers.get('content-type') || '').includes('json')) {
            try { data = raw ? JSON.parse(raw) : {}; }
            catch { throw new BillerHttpError('Biller returned invalid JSON', { code: 'INVALID_BILLER_RESPONSE', status: response.status }); }
        }
        return { status: response.status, ok: response.ok, data, headers: response.headers };
    } catch (error) {
        if (error.name === 'AbortError' || error.name === 'TimeoutError') {
            throw new BillerHttpError(`Biller request timed out after ${timeoutMs} ms`, { code: 'BILLER_TIMEOUT' });
        }
        if (error instanceof BillerHttpError) throw error;
        throw new BillerHttpError(`Biller connection failed: ${error.message}`, { code: 'BILLER_CONNECTION_ERROR' });
    } finally {
        clearTimeout(timeout);
    }
}

async function requestJson(url, options = {}) {
    const headers = { 'content-type': 'application/json', ...(options.headers || {}) };
    const response = await request(url, { ...options, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
    if (!response.ok) {
        const payload = response.data || {};
        const definitive = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
        throw new BillerHttpError(payload.message || payload.error || `Biller returned HTTP ${response.status}`, {
            code: payload.errorCode || 'BILLER_REJECTED',
            status: response.status,
            details: payload,
            definitive
        });
    }
    return response.data;
}

module.exports = { request, requestJson, BillerHttpError };
