'use strict';

const ElectroCoAdapter = require('../adapters/ElectroCoAdapter');
const AquaCoAdapter = require('../adapters/AquaCoAdapter');
const TopUpNetAdapter = require('../adapters/TopUpNetAdapter');
const NetCoAdapter = require('../adapters/NetCoAdapter');

const normalise = (value) => String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

class BillerAdapterFactory {
    constructor(options = {}) {
        this.adapters = {
            ELECTROCO: options.electroco || new ElectroCoAdapter(options.electrocoOptions),
            TESTELECTRO: options.electroco || new ElectroCoAdapter(options.electrocoOptions),
            AQUACO: options.aquaco || new AquaCoAdapter(options.aquacoOptions),
            TOPUPNET: options.topupnet || new TopUpNetAdapter(options.topupnetOptions),
            NETCO: options.netco || new NetCoAdapter(options.netcoOptions)
        };
    }

    getAdapter(code) {
        const key = normalise(code);
        const adapter = this.adapters[key];
        if (!adapter) {
            const error = new Error(`No biller adapter is registered for "${code}"`);
            error.statusCode = 400;
            throw error;
        }
        return adapter;
    }
}

module.exports = BillerAdapterFactory;
