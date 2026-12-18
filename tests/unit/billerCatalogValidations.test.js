'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const v = require('../../Modules/Biller Catalog/billers.validations');
const id = '123e4567-e89b-42d3-a456-426614174000';

const validBiller = () => ({
  code: 'ELEC', name: 'Electricity', service_type: 'UTILITY', adapter_code: 'ELECTROCO'
});
const validService = () => ({
  name: 'Electricity Bill', min_amount: '10.00', max_amount: '1000.00',
  fee_rule_id: id, active: true,
  input_fields: [{ name: 'accountNumber', label: 'Account Number', required: true, validation_regex: '^\\d+$' }]
});

test('UUID and actor validators cover valid, malformed and wrong-type values', () => {
  assert.equal(v.isValidUUID(id), true);
  for (const value of ['', null, 12, 'not-a-uuid', '123e4567-e89b-42d3-a456-42661417400Z']) {
    assert.equal(v.isValidUUID(value), false);
    assert.equal(v.validateActor(value), 'A valid admin actorId is required.');
  }
  assert.equal(v.validateActor(id), null);
});

test('biller creation validates each required field and maximum length', () => {
  assert.deepEqual(v.validateCreateBiller(validBiller()), []);
  for (const field of ['code', 'name', 'service_type', 'adapter_code']) {
    const data = validBiller();
    data[field] = '  ';
    assert.ok(v.validateCreateBiller(data).length > 0, `${field} should be required`);
  }
  for (const [field, length] of [['code', 51], ['name', 151], ['service_type', 81], ['adapter_code', 81]]) {
    const data = validBiller();
    data[field] = 'x'.repeat(length);
    assert.ok(v.validateCreateBiller(data).some(error => /cannot exceed/.test(error)), field);
  }
});

test('biller update accepts every allowed field and rejects invalid values and unknown fields', () => {
  assert.deepEqual(v.validateUpdateBiller({ code: 'NEW', name: 'New Biller', service_type: 'WATER', adapter_code: 'AQUA', active: false }), []);
  assert.ok(v.validateUpdateBiller({}).some(error => /At least one/.test(error)));
  assert.ok(v.validateUpdateBiller({ unexpected: true }).some(error => /cannot be updated/.test(error)));
  for (const [field, value] of [['code', ' '], ['code', 'x'.repeat(51)], ['name', ''], ['name', 'x'.repeat(151)], ['service_type', ''], ['service_type', 'x'.repeat(81)], ['adapter_code', ''], ['adapter_code', 'x'.repeat(81)], ['active', 'false']]) {
    assert.ok(v.validateUpdateBiller({ [field]: value }).length > 0, `${field}=${String(value).slice(0, 12)}`);
  }
});

test('service creation validates required name, amount formats, range and optional fields', () => {
  assert.deepEqual(v.validateCreateService(validService()), []);
  assert.ok(v.validateCreateService({}).length >= 3);
  for (const value of [null, '', '1.234', '-1', 'abc', Infinity]) {
    assert.ok(v.validateCreateService({ name: 'Service', min_amount: value, max_amount: '10' }).some(error => /Minimum amount/.test(error)));
    assert.ok(v.validateCreateService({ name: 'Service', min_amount: '1', max_amount: value }).some(error => /Maximum amount/.test(error)));
  }
  assert.ok(v.validateCreateService({ name: 'Service', min_amount: '20', max_amount: '10' }).some(error => /greater than or equal/.test(error)));
  assert.ok(v.validateCreateService({ ...validService(), fee_rule_id: 'bad' }).some(error => /fee rule ID/.test(error)));
  assert.deepEqual(v.validateCreateService({ ...validService(), fee_rule_id: null, active: false }), []);
  assert.ok(v.validateCreateService({ ...validService(), active: 1 }).some(error => /Active/.test(error)));
});

test('input fields validate array shape, names, labels, lengths and optional property types', () => {
  assert.deepEqual(v.validateCreateService({ ...validService(), input_fields: undefined }), []);
  assert.ok(v.validateCreateService({ ...validService(), input_fields: {} }).some(error => /must be an array/.test(error)));
  const errors = v.validateCreateService({ ...validService(), input_fields: [
    {},
    { name: 'x'.repeat(81), label: 'y'.repeat(151), validation_regex: 10, required: 'yes' }
  ] });
  assert.ok(errors.some(error => /name is required/.test(error)));
  assert.ok(errors.some(error => /label is required/.test(error)));
  assert.ok(errors.some(error => /name is too long/.test(error)));
  assert.ok(errors.some(error => /label is too long/.test(error)));
  assert.ok(errors.some(error => /invalid validation regex/.test(error)));
  assert.ok(errors.some(error => /required must be true or false/.test(error)));
  assert.ok(v.validateCreateService({ ...validService(), input_fields: [{ name: 'a', label: 'A', validation_regex: null, required: false }] }).length === 0);
});

test('service update accepts partial valid changes and rejects invalid or unsupported changes', () => {
  assert.deepEqual(v.validateUpdateService({ name: 'Updated' }), []);
  assert.deepEqual(v.validateUpdateService({ min_amount: '0', max_amount: '0', fee_rule_id: null, active: false }), []);
  assert.ok(v.validateUpdateService({}).some(error => /At least one/.test(error)));
  assert.ok(v.validateUpdateService({ adapter_code: 'X' }).some(error => /cannot be updated/.test(error)));
  for (const [field, value] of [['name', ' '], ['min_amount', '1.999'], ['max_amount', '-1'], ['fee_rule_id', 'bad'], ['active', 0]]) {
    assert.ok(v.validateUpdateService({ [field]: value }).length > 0, field);
  }
  assert.ok(v.validateUpdateService({ min_amount: '20', max_amount: '10' }).some(error => /greater than or equal/.test(error)));
});

test('fee rule validation covers fixed, percentage and tiered strategies', () => {
  assert.deepEqual(v.validateFeeRule({ rule_type: 'FIXED', fixed_amount: '0.00' }), []);
  assert.ok(v.validateFeeRule({ rule_type: 'FIXED', fixed_amount: '1.999' }).length);
  assert.deepEqual(v.validateFeeRule({ rule_type: 'PERCENTAGE', percentage: 0, minimum_fee: null }), []);
  assert.deepEqual(v.validateFeeRule({ rule_type: 'PERCENTAGE', percentage: '100', minimum_fee: '2.50' }), []);
  for (const percentage of [undefined, 'abc', -1, 100.01]) {
    assert.ok(v.validateFeeRule({ rule_type: 'PERCENTAGE', percentage }).some(error => /Percentage/.test(error)));
  }
  assert.ok(v.validateFeeRule({ rule_type: 'PERCENTAGE', percentage: 10, minimum_fee: '-1' }).some(error => /Minimum fee/.test(error)));
  assert.deepEqual(v.validateFeeRule({ rule_type: 'TIERED', threshold: '10', low_fee: '1.00', high_fee: '2.00' }), []);
  assert.equal(v.validateFeeRule({ rule_type: 'TIERED' }).length, 3);
  assert.equal(v.validateFeeRule({ rule_type: 'UNKNOWN' }).length, 1);
});

test('promotion validation checks strict calendar dates and date ordering', () => {
  assert.deepEqual(v.validatePromotion({ start_date: '2026-01-01', end_date: '2026-12-31' }), []);
  assert.deepEqual(v.validatePromotion({ start_date: '2024-02-29', end_date: '2024-02-29' }), []);
  for (const date of ['2026-02-30', '2025-02-29', '2026/01/01', '', null, 20260101]) {
    assert.ok(v.validatePromotion({ start_date: date, end_date: '2026-12-31' }).some(error => /start date/.test(error)));
    assert.ok(v.validatePromotion({ start_date: '2026-01-01', end_date: date }).some(error => /end date/.test(error)));
  }
  assert.ok(v.validatePromotion({ start_date: '2026-05-02', end_date: '2026-05-01' }).some(error => /before start date/.test(error)));
});

test('daily limit validation accepts positive precision and rejects invalid levels or values', () => {
  assert.deepEqual(v.validateDailyLimit({ verification_level: 'BASIC', daily_limit: '0.01' }), []);
  assert.deepEqual(v.validateDailyLimit({ verification_level: 'VERIFIED', daily_limit: 100 }), []);
  assert.ok(v.validateDailyLimit({ verification_level: 'ADMIN', daily_limit: '10' }).some(error => /Verification level/.test(error)));
  for (const value of [undefined, null, '', '0', 0, '-1', '1.234', 'abc', Infinity]) {
    assert.ok(v.validateDailyLimit({ verification_level: 'BASIC', daily_limit: value }).some(error => /Daily limit/.test(error)), String(value));
  }
});
