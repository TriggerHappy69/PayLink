'use strict';

class BillerAdapter {
    constructor(name) {
        if (new.target === BillerAdapter) {
            throw new Error('BillerAdapter is an abstract class');
        }
        this.name = name;
    }

    async inquire(_request) {
        throw new Error(`${this.name}.inquire() must be implemented`);
    }

    async pay(_request) {
        throw new Error(`${this.name}.pay() must be implemented`);
    }

    async queryPayment(_request) {
        throw new Error(`${this.name}.queryPayment() must be implemented`);
    }
}

module.exports = BillerAdapter;
