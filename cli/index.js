#!/usr/bin/env node
'use strict';

// PayLink interactive client. This is a client for the existing REST API;
// it does not create authentication or permissions that the backend lacks.
const readline = require('readline');
const https = require('https');
const http = require('http');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q, def = '') => new Promise(resolve => rl.question(`${q}${def !== '' ? ` [${def}]` : ''}: `, a => resolve(a.trim() || String(def))));
const pause = () => ask('\nPress Enter to continue');
const json = (s, fallback = {}) => { if (!s) return fallback; try { return JSON.parse(s); } catch { console.log('Invalid JSON. Try again.'); return null; } };
let baseUrl = (process.env.PAYLINK_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
let currentCustomerId = '';
let currentCustomer = null;
let currentAgentId = '';
let actorId = '';
let currentRole = '';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const operations = [
 { group:'Accounts & Wallet / Admin', title:'Create Agent', method:'POST', path:'/api/accounts/agents' },
 { group:'Accounts & Wallet', title:'Register customer', method:'POST', path:'/api/accounts/register', fields:[['name','Customer full name'],['phone','Phone number'],['nationalId','14-digit national ID'],['email','Email (optional)']], saveCustomer:true },
 { group:'Accounts & Wallet', title:'List all customers (admin)', method:'GET', path:'/api/accounts' },
 { group:'Accounts & Wallet', title:'View customer profile', method:'GET', path:'/api/accounts/:id', params:['id'] },
 { group:'Accounts & Wallet', title:'Update customer profile', method:'PUT', path:'/api/accounts/:id', params:['id'], fields:[['name','Name (optional)'],['phone','Phone (optional)'],['email','Email (optional)']] },
 { group:'Accounts & Wallet', title:'Upgrade verification (admin)', method:'PATCH', path:'/api/accounts/:id/verification', params:['id'], fields:[['approvedBy','Approver ID'],['reason','Reason']] },
 { group:'Accounts & Wallet', title:'View wallet balance & history', method:'GET', path:'/api/accounts/:id/wallet', params:['id'] },
 { group:'Accounts & Wallet', title:'Top up wallet', method:'POST', path:'/api/accounts/:id/topups', params:['id'], fields:[['amount','Amount'],['source','Source: SIMULATED_CARD or AGENT_CASH'],['agentId','Agent ID (only for AGENT_CASH)']] },

 { group:'Biller Catalog', title:'Browse active billers & services', method:'GET', path:'/api/billers' },
 { group:'Biller Catalog', title:'View biller details', method:'GET', path:'/api/billers/:id', params:['id'] },
 { group:'Biller Catalog / Admin', title:'Create biller', method:'POST', path:'/api/billers', actor:true, fields:[['code','Biller code'],['name','Biller name'],['service_type','Service type'],['adapter_code','Adapter code']] },
 { group:'Biller Catalog / Admin', title:'Update biller', method:'PATCH', path:'/api/billers/:id', params:['id'], actor:true, jsonBody:true, hint:'Allowed: code, name, service_type, adapter_code, active' },
 { group:'Biller Catalog / Admin', title:'Disable biller', method:'PATCH', path:'/api/billers/:id/disable', params:['id'], actor:true },
 { group:'Biller Catalog / Admin', title:'Create service', method:'POST', path:'/api/billers/:billerId/services', params:['billerId'], actor:true, jsonBody:true, hint:'Fields include name, min_amount, max_amount, optional fee_rule_id, active, input_fields array.' },
 { group:'Biller Catalog / Admin', title:'Update service', method:'PATCH', path:'/api/billers/services/:serviceId', params:['serviceId'], actor:true, jsonBody:true, hint:'Allowed: name, min_amount, max_amount, fee_rule_id, active' },
 { group:'Biller Catalog / Admin', title:'Disable service', method:'PATCH', path:'/api/billers/services/:serviceId/disable', params:['serviceId'], actor:true },
 { group:'Biller Catalog / Admin', title:'Create fee rule', method:'POST', path:'/api/billers/fee-rules', actor:true, jsonBody:true, hint:'Enter the fee-rule fields required by your configured billers.validations.js.' },
 { group:'Biller Catalog / Admin', title:'Update fee rule', method:'PATCH', path:'/api/billers/fee-rules/:feeRuleId', params:['feeRuleId'], actor:true, jsonBody:true, hint:'Enter only the fee-rule fields you want to update.' },
 { group:'Biller Catalog / Admin', title:'Create promotion', method:'POST', path:'/api/billers/:billerId/promotions', params:['billerId'], actor:true, jsonBody:true, hint:'Enter promotion fields required by the API.' },
 { group:'Biller Catalog / Admin', title:'Update promotion', method:'PATCH', path:'/api/billers/promotions/:promotionId', params:['promotionId'], actor:true, jsonBody:true, hint:'Enter promotion fields to update.' },
 { group:'Biller Catalog / Admin', title:'View daily limits', method:'GET', path:'/api/billers/admin/daily-limits', actor:true },
 { group:'Biller Catalog / Admin', title:'Update daily limit', method:'PATCH', path:'/api/billers/admin/daily-limits', actor:true, jsonBody:true, hint:'Enter the limit fields required by the API.' },

 { group:'Payment Processing', title:'Inquire about a bill', method:'POST', path:'/api/integration/inquiries', guided:true },
 { group:'Payment Processing', title:'Pay a bill', method:'POST', path:'/api/payments', guided:true },
 { group:'Payment Processing', title:'Check payment status', method:'GET', path:'/api/payments/:reference', params:['reference'] },
 { group:'Payment Processing / Dev tools', title:'Dispatch payment (development only)', method:'POST', path:'/api/payments/:reference/dispatch', params:['reference'] },
 { group:'Payment Processing / Dev tools', title:'Submit biller result (development only)', method:'POST', path:'/api/payments/:reference/biller-result', params:['reference'], fields:[['result','Result: SUCCESS, FAILED, UNKNOWN'],['billerReference','Biller reference (optional)'],['reason','Failure reason (optional)'],['source','Source (default BILLER)']] },

 { group:'Biller Integration', title:'Run biller inquiry', method:'POST', path:'/api/integration/inquiries', fields:[['serviceId','Service ID'],['accountNumber','Account number']] },
 { group:'Biller Integration', title:'Dispatch through biller adapter', method:'POST', path:'/api/integration/payments/:reference/dispatch', params:['reference'], fields:[['mockMode','Mock mode: success, failed, timeout (optional)']] },
 { group:'Biller Integration', title:'Receive TopUpNet callback', method:'POST', path:'/api/integration/topupnet/callback', fields:[['paymentReference','Payment reference'],['status','Status: success or failed']] },
 { group:'Biller Integration', title:'View pending NetCo payments (admin)', method:'GET', path:'/api/integration/netco/pending' },
 { group:'Biller Integration', title:'Submit pending NetCo payments as daily batch (admin)', method:'POST', path:'/api/integration/netco/batches' },
 { group:'Biller Integration', title:'Process NetCo settlement results (admin)', method:'GET', path:'/api/integration/netco/batches/:batchReference/results', params:['batchReference'] },

 { group:'Fees & Commission', title:'Calculate fee', method:'POST', path:'/api/fees/calculate', fields:[['serviceId','Service ID'],['amount','Amount']] },
 { group:'Fees & Commission', title:'View fee rules', method:'GET', path:'/api/fees/rules' },
 { group:'Fees & Commission', title:'View commission details', method:'GET', path:'/api/fees/commissions/:paymentReference', params:['paymentReference'] },
 { group:'Fees & Commission', title:'Credit agent commission', method:'POST', path:'/api/fees/commissions/:paymentReference/credit', params:['paymentReference'], fields:[['rate','Commission rate percentage (optional)']] },

 { group:'Notifications', title:'View SMS & Push notifications for payment', method:'GET', path:'/api/notifications/payments/:paymentId', params:['paymentId'] },

 { group:'Reconciliation', title:'Import settlement file', method:'POST', path:'/api/reconciliation/files/import', fields:[['billerCode','Biller code'],['settlementDate','Settlement date (YYYY-MM-DD)'],['fileName','File name'],['format','Format: JSON or CSV']], optionalObject:'content', contentHint:'Paste settlement content as JSON (array/object) or a JSON string.' },
 { group:'Reconciliation', title:'List settlement files', method:'GET', path:'/api/reconciliation/files' },
 { group:'Reconciliation', title:'Run reconciliation', method:'POST', path:'/api/reconciliation/files/:fileId/run', params:['fileId'], fields:[['completeFile','Complete file? true or false']] },
 { group:'Reconciliation', title:'View reconciliation report', method:'GET', path:'/api/reconciliation/files/:fileId/report', params:['fileId'] },
 { group:'Reconciliation', title:'Review reconciliation difference', method:'PATCH', path:'/api/reconciliation/differences/:differenceId/review', params:['differenceId'], fields:[['reviewStatus','OPEN, UNDER_REVIEW, or RESOLVED'],['note','Review note (optional)']] }
];

function request(method, path, body, headers={}) {
  return new Promise(resolve => {
    const url = new URL(baseUrl + path);
    const lib = url.protocol === 'https:' ? https : http;
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = lib.request(url, { method, headers: { ...(data ? {'Content-Type':'application/json','Content-Length':data.length}:{}), ...headers } }, res => {
      let raw=''; res.setEncoding('utf8'); res.on('data', c => raw += c);
      res.on('end', () => { let parsed; try { parsed=JSON.parse(raw); } catch { parsed=raw; } resolve({status:res.statusCode, data:parsed}); });
    });
    req.setTimeout(20000, () => req.destroy(new Error('Request timed out')));
    req.on('error', e => resolve({error:e.message}));
    if (data) req.write(data); req.end();
  });
}
function printResult(r) {
  console.log('\n' + '='.repeat(58));
  if (r.error) console.log('Connection error:', r.error);
  else { console.log(`HTTP ${r.status}`); console.log(typeof r.data === 'string' ? r.data : JSON.stringify(r.data, null, 2)); }
  console.log('='.repeat(58));
}
async function readFields(op) {
  const body = {};
  for (const [key,label,kind] of (op.fields || [])) {
    let def = '';
    if (key === 'customerId' && currentCustomerId) def = currentCustomerId;
    if (key === 'agentId' && currentAgentId) def = currentAgentId;
    if (key === 'approvedBy' && actorId) def = actorId;
    if (key === 'source') def = 'SIMULATED_CARD';
    if (key === 'result') def = 'SUCCESS';
    if (key === 'source' && op.group.startsWith('Payment')) def = 'BILLER';
    if (key === 'completeFile') def = 'false';
    if (key === 'format') def = 'JSON';
    if (key === 'rate') def = '';
    const val = (key === 'customerId' && currentCustomerId) || (key === 'agentId' && currentAgentId) || (key === 'approvedBy' && actorId)
      ? def : await ask(key === 'approvedBy' ? 'Admin / Approver ID' : label, def);
    if (key === 'approvedBy' && val) actorId = val;
    if (val !== '') {
      if (key === 'completeFile') body[key] = val.toLowerCase() === 'true';
      else body[key] = val;
    }
    if (kind === 'customer' && !body[key] && currentCustomerId) body[key] = currentCustomerId;
  }
  if (op.optionalObject === 'inputData') {
    const val = await ask('Extra account/service data as JSON object (optional; Enter to skip)', '');
    if (val) { const parsed=json(val, null); if (parsed === null) return null; body.inputData=parsed; }
  }
  if (op.optionalObject === 'content') {
    const val = await ask(op.contentHint, '');
    if (!val) { console.log('Settlement content is required.'); return null; }
    const parsed=json(val, val);
    body.content=parsed;
  }
  return body;
}
async function getCurrentPayments() {
  if (!currentCustomerId) return [];
  const r = await request('GET', `/api/accounts/${encodeURIComponent(currentCustomerId)}/wallet`);
  if (r.error || r.status < 200 || r.status >= 300) { printResult(r); return []; }
  const data = r.data && r.data.data;
  return data && Array.isArray(data.transactions)
    ? data.transactions.filter(t => t.type === 'PAYMENT' && t.id && t.reference)
    : [];
}

async function choosePayment(promptText = 'Choose payment number') {
  const payments = await getCurrentPayments();
  if (!payments.length) {
    console.log('\nNo payments found for this customer yet. Make a payment first.');
    return null;
  }
  console.log('\n========== YOUR PAYMENTS ==========');
  payments.slice().reverse().forEach((p, i) => {
    console.log(`${i + 1}. ${p.reference} | Bill ${p.billAmount} EGP | Fee ${p.feeAmount} EGP | Total ${p.amount} EGP | ${p.status}`);
  });
  console.log('0. Back');
  const n = Number(await ask(promptText));
  if (!Number.isInteger(n) || n < 1 || n > payments.length) return null;
  return payments.slice().reverse()[n - 1];
}

async function chooseCatalogService() {
  const r = await request('GET', '/api/billers');
  if (r.error || r.status < 200 || r.status >= 300) { printResult(r); return null; }
  const billers = Array.isArray(r.data && r.data.data) ? r.data.data : [];
  if (!billers.length) { console.log('No active billers/services are available.'); return null; }
  console.log('\n========== SELECT BILLER ==========');
  billers.forEach((b, i) => console.log(`${i + 1}. ${b.name} (${b.code})`));
  console.log('0. Back');
  const bi = Number(await ask('Choose biller number'));
  if (!Number.isInteger(bi) || bi < 1 || bi > billers.length) return null;
  const biller = billers[bi - 1];
  const services = Array.isArray(biller.services) ? biller.services : [];
  if (!services.length) { console.log('This biller has no active services.'); return null; }
  console.log(`\n========== ${biller.name.toUpperCase()} SERVICES ==========`);
  services.forEach((v, i) => console.log(`${i + 1}. ${v.name} | Min ${v.min_amount} | Max ${v.max_amount}`));
  console.log('0. Back');
  const si = Number(await ask('Choose service number'));
  if (!Number.isInteger(si) || si < 1 || si > services.length) return null;
  return { biller, service: services[si - 1] };
}

async function collectServiceInput(service) {
  const inputData = {};
  for (const f of (service.input_fields || [])) {
    const label = f.label || f.name;
    const val = await ask(`${label}${f.required ? ' (required)' : ' (optional)'}`);
    if (!val && f.required) { console.log(`${label} is required.`); return null; }
    if (val) inputData[f.name] = val;
  }
  return inputData;
}

async function resolveCustomerByPhone() {
  const phone = await ask('Customer mobile number');
  if (!phone) return null;
  const r = await request('GET', '/api/accounts');
  const customers = unwrapList(r);
  const customer = customers.find(c => String(c.phone || '').replace(/\D/g, '') === phone.replace(/\D/g, ''));
  if (!customer) { console.log('Customer not found. Check the mobile number.'); return null; }
  console.log(`Customer: ${customer.name} (${customer.phone})`);
  return customer;
}

async function guidedBillFlow(isPayment) {
  let paymentCustomerId = currentCustomerId;
  if (currentRole === 'Agent') {
    const customer = await resolveCustomerByPhone();
    if (!customer) return;
    paymentCustomerId = customer.id;
  }
  if (!paymentCustomerId) { console.log('No customer account is selected.'); return; }
  const selected = await chooseCatalogService();
  if (!selected) return;
  const { biller, service } = selected;
  const billerCode = String(biller.code || '').toUpperCase();

  const isNetCo = billerCode === 'NETCO' || String(biller.adapter_code || '').toUpperCase() === 'NETCO';
  const inputData = await collectServiceInput(service);
  if (inputData === null) return;

  // Use the service's configured input field as the account identifier.
  // This prevents asking for the meter/account number twice.
  const accountKeys = ['accountNumber', 'meterNumber', 'phoneNumber', 'accountNo', 'account_number', 'meter_number', 'phone_number'];
  let accountRef = '';
  for (const key of accountKeys) {
    if (inputData[key]) { accountRef = String(inputData[key]).trim(); break; }
  }
  if (!accountRef) {
    const firstRequired = (service.input_fields || []).find(f => f.required);
    if (firstRequired && inputData[firstRequired.name]) accountRef = String(inputData[firstRequired.name]).trim();
  }
  if (!accountRef) {
    accountRef = await ask('Account / meter / mobile number');
  }
  if (!accountRef) { console.log('Account reference is required.'); return; }

  // NetCo invoices are retrieved from the mock; the customer must not enter the amount.
  if (isNetCo) {
    console.log('\nContacting NetCo to retrieve the invoice...');
    const inquiry = await request('POST', '/api/integration/inquiries', {
      serviceId: service.id,
      accountNumber: accountRef
    });

    if (inquiry.error || inquiry.status < 200 || inquiry.status >= 300 ||
        !inquiry.data || inquiry.data.success === false) {
      printResult(inquiry);
      return;
    }

    const inquiryData = inquiry.data.data || inquiry.data;
    const invoice = inquiryData.invoice || inquiryData;
    const amount = Number(invoice.amount ?? invoice.billAmount ?? invoice.bill_amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      console.log('\nNetCo did not return a valid invoice amount. Payment was not submitted.');
      printResult(inquiry);
      return;
    }

    if (
    invoice.payable === false ||
    (invoice.status &&
        invoice.status.toUpperCase() !== 'UNPAID')
) {
    console.log(`\nThis NetCo invoice cannot be paid. Current status: ${invoice.status}.`);
    printResult(inquiry);
    return;
}

    const feeResult = await request('POST', '/api/fees/calculate', { serviceId: service.id, amount });
    if (feeResult.error || feeResult.status < 200 || feeResult.status >= 300 ||
        !feeResult.data || feeResult.data.success === false) {
      console.log('Could not calculate the fee; payment was not submitted.');
      printResult(feeResult);
      return;
    }

    const feeData = feeResult.data.data || feeResult.data;
    const fee = Number(feeData.feeAmount ?? feeData.fee_amount ?? feeData.fee ?? 0);
    const total = Number(feeData.totalAmount ?? feeData.total_amount ?? amount + fee);

    console.log('\n========== NETCO INVOICE ==========');
    console.log(`Biller: ${biller.name}`);
    console.log(`Service: ${service.name}`);
    console.log(`Account: ${invoice.accountNumber || accountRef}`);
    console.log(`Invoice ID: ${invoice.invoiceId || invoice.invoice_id || 'N/A'}`);
    console.log(`Invoice status: ${invoice.status}`);
    console.log(`Bill amount: ${amount.toFixed(2)} EGP`);
    console.log(`Service fee: ${fee.toFixed(2)} EGP`);
    console.log(`Total: ${total.toFixed(2)} EGP`);
    console.log('Settlement: Automatically submitted by the NetCo scheduler.');

    if (!isPayment) return;

    const confirm = (await ask('Confirm and reserve funds? (yes/no)', 'no')).toLowerCase();
    if (!['yes', 'y'].includes(confirm)) {
      console.log('Payment cancelled.');
      return;
    }

    const idempotencyKey = `CLI-NETCO-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
    const netcoInput = { ...inputData };
    if (!netcoInput.accountNumber) netcoInput.accountNumber = accountRef;
    if (invoice.invoiceId && !netcoInput.invoiceId) netcoInput.invoiceId = invoice.invoiceId;

    const body = {
      customerId: paymentCustomerId,
      serviceId: service.id,
      billAccountRef: accountRef,
      billAmount: amount,
      inputData: netcoInput,
      idempotencyKey
    };
    if (currentRole === 'Agent' && currentAgentId) body.agentId = currentAgentId;

    const created = await request('POST', '/api/payments', body, { 'Idempotency-Key': idempotencyKey });
    printResult(created);
    if (created.error || created.status < 200 || created.status >= 300 ||
        !created.data || created.data.success === false) {
      console.log('NetCo payment was not created. No batch submission was attempted.');
      return;
    }

    const createdData = created.data.data || created.data.payment || created.data;
    console.log('\nNetCo payment created and funds reserved.');
    console.log(`Payment reference: ${createdData.reference || createdData.paymentReference || 'See response above'}`);
    console.log('Status: FUNDS_HELD / The NetCo scheduler will submit and settle it automatically.');
    console.log('Do not create the same payment again.');
    return;
  }

  console.log('\nContacting the biller to retrieve the actual amount...');
  const inquiry = await request('POST', '/api/integration/inquiries', {
    serviceId: service.id,
    accountNumber: accountRef
  });
  if (inquiry.error || inquiry.status < 200 || inquiry.status >= 300 || !inquiry.data || inquiry.data.success === false) {
    printResult(inquiry);
    return;
  }
  const inquiryData = inquiry.data && inquiry.data.data ? inquiry.data.data : inquiry.data;
  const amountRaw = inquiryData.billAmount ?? inquiryData.bill_amount ?? inquiryData.amount;
  const amount = Number(amountRaw);
  if (!Number.isFinite(amount) || amount <= 0) {
    console.log('\nThe biller did not return a valid payable amount. Payment was not submitted.');
    printResult(inquiry);
    return;
  }

  console.log('\n========== BILL INQUIRY RESULT ==========');
  console.log(`Biller: ${inquiryData.biller || biller.name}`);
  console.log(`Service: ${inquiryData.service || service.name}`);
  console.log(`Account: ${accountRef}`);
  console.log(`Outstanding amount: ${amount.toFixed(2)} EGP`);
  if (inquiryData.billerReference) console.log(`Biller reference: ${inquiryData.billerReference}`);
  if (!isPayment) return;

  const feeResult = await request('POST', '/api/fees/calculate', { serviceId: service.id, amount });
  if (feeResult.error || feeResult.status < 200 || feeResult.status >= 300) {
    console.log('\nCould not calculate the fee, so payment was not submitted.');
    printResult(feeResult); return;
  }
  const feeData = feeResult.data && feeResult.data.data || {};
  const fee = Number(feeData.feeAmount ?? feeData.fee_amount ?? feeData.fee ?? 0);
  const total = Number(feeData.totalAmount ?? feeData.total_amount ?? (amount + fee));
  console.log('\n========== PAYMENT SUMMARY ==========');
  console.log(`Biller: ${biller.name}`);
  console.log(`Service: ${service.name}`);
  console.log(`Account: ${accountRef}`);
  console.log(`Bill amount: ${amount.toFixed(2)} EGP`);
  console.log(`Service fee: ${fee.toFixed(2)} EGP`);
  console.log(`Total: ${total.toFixed(2)} EGP`);
  const confirm = (await ask('Confirm payment? (yes/no)', 'no')).toLowerCase();
  if (!['yes', 'y'].includes(confirm)) { console.log('Payment cancelled.'); return; }

  const idempotencyKey = `CLI-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  // Keep only the service's configured input fields. AquaCo, for example,
  // expects accountNo rather than an extra accountNumber property. The
  // integration layer can resolve the identifier from the configured field
  // or fall back to billAccountRef.
  const paymentInput = { ...inputData };
  const body = {
    customerId: paymentCustomerId,
    serviceId: service.id,
    billAccountRef: accountRef,
    billAmount: amount,
    inputData: paymentInput,
    idempotencyKey
  };
  if (currentRole === 'Agent' && currentAgentId) body.agentId = currentAgentId;
  const paid = await request('POST', '/api/payments', body, { 'Idempotency-Key': idempotencyKey });
  printResult(paid);

  // A successful create only reserves wallet funds (FUNDS_HELD). Continue
  // with the real biller integration dispatch; do not use the dev-only route.
  if (paid.error || paid.status < 200 || paid.status >= 300 || !paid.data || paid.data.success === false) {
    console.log('Payment was not created successfully; dispatch was not attempted.');
    return;
  }
  const paymentData = paid.data.data || paid.data.payment || paid.data;
  const paymentReference = paymentData.reference || paymentData.paymentReference || paymentData.payment_reference;
  if (!paymentReference) {
    console.log('Payment was created, but the response did not contain a payment reference. Do not submit the payment again.');
    return;
  }

  console.log('\nPayment created. Dispatching to the biller automatically...');
  const dispatched = await request('POST', `/api/integration/payments/${encodeURIComponent(paymentReference)}/dispatch`, {});
  printResult(dispatched);
  if (dispatched.error || dispatched.status < 200 || dispatched.status >= 300 || (dispatched.data && dispatched.data.success === false)) {
    console.log('Automatic dispatch did not complete. The payment may still be FUNDS_HELD; do not create it again.');
    return;
  }

  console.log('\n========== LATEST PAYMENT STATUS =========');
  const latest = await request('GET', `/api/payments/${encodeURIComponent(paymentReference)}`);
  printResult(latest);
}

async function getAgentSummary() {
  if (!currentAgentId) { console.log('Agent account is not configured.'); return null; }
  const r = await request('GET', `/api/accounts/${encodeURIComponent(currentAgentId)}/wallet`);
  if (r.error || r.status < 200 || r.status >= 300 || !r.data || r.data.success === false) { printResult(r); return null; }
  return r.data.data || r.data;
}

async function showAgentWallet() {
  const summary = await getAgentSummary();
  if (!summary) return;
  console.log('\n========== AGENT WALLET ==========');
  console.log(`Available balance: ${summary.availableBalance} ${summary.currency || 'EGP'}`);
  console.log(`Held balance: ${summary.heldBalance} ${summary.currency || 'EGP'}`);
  console.log('\nTransactions:');
  (summary.transactions || []).slice().reverse().forEach((t, i) => {
    console.log(`${i + 1}. ${t.type === 'PAYMENT' ? t.reference : (t.entryType || t.type)} | ${t.amount} EGP | ${t.status || t.reason || ''}`);
  });
  if (!(summary.transactions || []).length) console.log('No wallet transactions yet.');
}

async function showAgentCommissions() {
  const summary = await getAgentSummary();
  if (!summary) return;
  const entries = (summary.transactions || []).filter(t => t.type === 'LEDGER_ENTRY' && t.entryType === 'COMMISSION');
  const total = entries.reduce((sum, t) => sum + Number(t.amount || 0), 0);
  console.log('\n========== MY COMMISSIONS ==========');
  console.log(`Total credited commissions: ${total.toFixed(2)} EGP`);
  if (!entries.length) console.log('No commissions have been credited to this Agent yet.');
  entries.slice().reverse().forEach((t, i) => console.log(`${i + 1}. ${Number(t.amount).toFixed(2)} EGP | ${t.reason} | ${t.createdAt}`));
}

async function showAgentPayments() {
  const summary = await getAgentSummary();
  if (!summary) return;
  const payments = (summary.transactions || []).filter(t => t.type === 'PAYMENT');
  console.log('\n========== MY PROCESSED PAYMENTS ==========');
  if (!payments.length) { console.log('No payments processed by this Agent yet.'); return; }
  payments.slice().reverse().forEach((p, i) => console.log(`${i + 1}. ${p.reference} | ${p.billAmount} EGP | Fee ${p.feeAmount} EGP | Total ${p.amount} EGP | ${p.status}`));
}

async function topUpMyAgentWallet() {
  if (!UUID_RE.test(currentAgentId)) { console.log('Agent session has no valid account ID. Return to role selection and enter the full UUID created by Admin.'); return; }
  const amount = await ask('Amount to add to my wallet (EGP)');
  if (!amount || !/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) { console.log('Enter a valid positive amount.'); return; }
  const r = await request('POST', `/api/accounts/${encodeURIComponent(currentAgentId)}/topups`, { amount:Number(amount), source:'SIMULATED_CARD' });
  printResult(r);
}

async function topUpCustomerWalletAsAgent() {
  const customer = await resolveCustomerByPhone();
  if (!customer) return;
  const amount = await ask('Cash amount to add (EGP)');
  if (!amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0) { console.log('Enter a valid positive amount.'); return; }
  const r = await request('POST', `/api/accounts/${encodeURIComponent(customer.id)}/topups`, {
    amount: Number(amount), source: 'AGENT_CASH', agentId: currentAgentId
  });
  printResult(r);
}

async function agentPaymentStatus() {
  const summary = await getAgentSummary();
  if (!summary) return;
  const payments = (summary.transactions || []).filter(t => t.type === 'PAYMENT').slice().reverse();
  if (!payments.length) { console.log('No Agent payments found yet.'); return; }
  payments.forEach((p, i) => console.log(`${i + 1}. ${p.reference} | ${p.status} | ${p.totalAmount || p.amount} EGP`));
  const n = Number(await ask('Choose payment number'));
  if (!Number.isInteger(n) || n < 1 || n > payments.length) return;
  printResult(await request('GET', `/api/payments/${encodeURIComponent(payments[n - 1].reference)}`));
}

async function runAgentOperation(choice) {
  if (choice === 1) return showAgentWallet();
  if (choice === 2) return topUpMyAgentWallet();
  if (choice === 3) return topUpCustomerWalletAsAgent();
  if (choice === 4) return guidedBillFlow(false);
  if (choice === 5) return guidedBillFlow(true);
  if (choice === 6) return agentPaymentStatus();
  if (choice === 7) return showAgentCommissions();
  if (choice === 8) return showAgentPayments();
}

async function chooseAdminCustomer() {
  const result = await request('GET', '/api/accounts');
  const customers = unwrapList(result);
  if (!customers.length) {
    printResult(result);
    console.log('No customers are available to select.');
    return null;
  }
  console.log('\n========== SELECT CUSTOMER =========');
  customers.forEach((c, i) => console.log(`${i + 1}. ${c.name || 'Unnamed'} | ${c.phone || 'No phone'} | ${c.status || 'ACTIVE'}`));
  console.log('0. Back');
  const n = Number(await ask('Choose customer number'));
  if (!Number.isInteger(n) || n < 1 || n > customers.length) return null;
  return customers[n - 1];
}

async function runOperation(op) {
  if (op.title === 'Create Agent') {
    if (!actorId) actorId = await ask('Admin account ID', '');
    if (!UUID_RE.test(actorId)) { console.log('Invalid Admin ID. Enter the full Admin UUID.'); actorId = ''; return; }
    const name = await ask('Agent full name');
    const phone = await ask('Agent mobile number');
    const email = await ask('Agent email (optional)', '');
    const terminalId = await ask('Terminal ID (optional)', '');
    const r = await request('POST', '/api/accounts/agents', { name, phone, email: email || null, terminalId: terminalId || null, adminId: actorId });
    printResult(r);
    if (r.status === 201 && r.data && r.data.data && r.data.data.agent) {
      const a = r.data.data.agent;
      console.log(`\nAgent created: ${a.name} | ${a.phone} | ID: ${a.id}`);
      console.log('Wallet created automatically with 0.00 EGP. Save this ID for Agent login.');
    }
    return;
  }
  if (op.title === 'Inquire about a bill') { await guidedBillFlow(false); return; }
  if (op.title === 'Pay a bill') { await guidedBillFlow(true); return; }
  if (op.title === 'Check payment status') {
    const payment = await choosePayment();
    if (!payment) return;
    printResult(await request('GET', `/api/payments/${encodeURIComponent(payment.reference)}`));
    return;
  }
  if (op.title === 'View commission details' || op.title === 'Credit agent commission') {
    const payment = await choosePayment('Choose payment number');
    if (!payment) return;
    const suffix = op.title === 'Credit agent commission' ? '/credit' : '';
    let body;
    if (suffix) {
      const rate = await ask('Commission rate percentage (optional; Enter for default)', '');
      body = rate ? { rate } : {};
    }
    printResult(await request(op.method, `/api/fees/commissions/${encodeURIComponent(payment.reference)}${suffix}`, body));
    return;
  }
  if (op.title === 'View fee rules') {
    const r = await request('GET', '/api/fees/rules');
    if (r.error || r.status < 200 || r.status >= 300) { printResult(r); return; }
    const rules = Array.isArray(r.data && r.data.data) ? r.data.data : [];
    console.log('\n========== SERVICE FEES ==========');
    if (!rules.length) console.log('No fee rules configured.');
    rules.forEach((x, i) => {
      const calculation = x.rule_type === 'FIXED' ? `Fixed: ${x.fixed_amount} EGP`
        : x.rule_type === 'PERCENTAGE' ? `Percentage: ${x.percentage}% (minimum ${x.minimum_fee} EGP)`
        : x.rule_type === 'TIERED' ? `Up to ${x.threshold} EGP: ${x.low_fee} EGP; above: ${x.high_fee} EGP`
        : 'No rule configured';
      console.log(`${i + 1}. ${x.biller_name} - ${x.service_name} | ${calculation} | Limits ${x.min_amount}-${x.max_amount} EGP`);
    });
    return;
  }
  if (op.title === 'View SMS & Push notifications for payment') {
    const payment = await choosePayment();
    if (!payment) return;
    const result = await request('GET', `/api/notifications/payments/${encodeURIComponent(payment.id)}`);
    printResult(result);
    return;
  }
  if (op.title === 'Pay a bill' && currentRole === 'Agent' && !currentCustomerId) {
    console.log('Select the customer whose bill the Agent will pay.');
    if (!(await chooseCustomer())) return;
  }
  let path = op.path;
  let selectedAdminCustomer = null;
  const adminAccountActions = ['View customer profile', 'Update customer profile', 'Upgrade verification (admin)'];
  if (currentRole === 'Admin' && adminAccountActions.includes(op.title)) {
    selectedAdminCustomer = await chooseAdminCustomer();
    if (!selectedAdminCustomer) return;
  }
  for (const p of (op.params || [])) {
    let def = p === 'id' && selectedAdminCustomer ? selectedAdminCustomer.id : (p === 'id' && currentCustomerId ? currentCustomerId : '');
    if (p === 'id' && currentRole === 'Agent' && currentAgentId) def = currentAgentId;
    const value = def && (p === 'id') ? def : await ask(`${p}`, def);
    if (!value) { console.log(`${p} is required.`); return; }
    path = path.replace(':'+p, encodeURIComponent(value));
  }
  let body;
  if (op.fields) {
    body = await readFields(op);
    if (body === null) return;
    if (op.jsonBody) {
      console.log(op.hint || 'Enter request details.');
      const raw = await ask('Request details as JSON object');
      body = json(raw, null); if (!body) return;
    }
  } else if (op.jsonBody) {
    console.log(op.hint || 'Enter request details.');
    const raw = await ask('Request details as JSON object');
    body = json(raw, null); if (!body) return;
  }
  const headers = {};
  if (op.actor) {
    if (!actorId) actorId = await ask('Admin account ID (enter once for this session)', '');
    if (!actorId) { console.log('This admin operation requires x-actor-id.'); return; }
    headers['x-actor-id'] = actorId;
  }
  if (op.title === 'Pay a bill' && currentRole === 'Agent' && currentAgentId) body.agentId = currentAgentId;
  if (op.title === 'Pay a bill' && currentRole === 'Customer' && currentCustomerId) body.customerId = currentCustomerId;
  if (op.title === 'Pay a bill' && body.idempotencyKey) headers['Idempotency-Key'] = body.idempotencyKey;
  const r = await request(op.method, path, body, headers);
  printResult(r);
  if (op.saveCustomer && r.status >= 200 && r.status < 300 && r.data && r.data.data) {
    const customer = r.data.data.customer || r.data.data;
    const id = customer.id || customer.customerId || r.data.data.customerId;
    if (id) {
      currentCustomerId = id;
      currentCustomer = { id, name: customer.name || 'New customer', phone: customer.phone || '' };
      console.log(`\n✓ Current customer selected: ${currentCustomer.name}${currentCustomer.phone ? ` (${currentCustomer.phone})` : ''}`);
      console.log('  Wallet was created automatically by the backend.');
    } else {
      console.log('\nCustomer was registered, but the API response did not include its account ID.');
      console.log('The CLI cannot silently select this account until the backend returns the created account ID.');
    }
  }
}
function unwrapList(result) {
  if (!result || result.error || !result.data) return [];
  const payload = result.data.data;
  return Array.isArray(payload) ? payload : (Array.isArray(result.data) ? result.data : []);
}

async function chooseCustomer() {
  console.log('\nLoading customers...');
  const result = await request('GET', '/api/accounts');
  const customers = unwrapList(result);
  if (!customers.length) {
    printResult(result);
    console.log('\nNo customers were returned. You can register a new customer first.');
    return false;
  }
  console.log('\n========== SELECT CUSTOMER ==========');
  customers.forEach((c, i) => {
    console.log(`${i + 1}. ${c.name || 'Unnamed'}  |  ${c.phone || 'No phone'}  |  ${c.status || 'ACTIVE'}`);
  });
  console.log('0. Back');
  const n = Number(await ask('Choose customer number'));
  if (!Number.isInteger(n) || n < 0 || n > customers.length) {
    console.log('Invalid choice.');
    return false;
  }
  if (n === 0) return false;
  const c = customers[n - 1];
  currentCustomerId = c.id;
  currentCustomer = c;
  console.log(`\n✓ Selected: ${c.name} (${c.phone || 'No phone'})`);
  return true;
}

async function chooseCustomerOrRegister() {
  console.log('\nCUSTOMER ACCOUNT');
  console.log('1. Select existing customer');
  console.log('2. Register new customer');
  console.log('0. Back');
  const n = Number(await ask('Choose'));
  if (n === 1) return chooseCustomer();
  if (n === 2) {
    const op = operations.find(o => o.title === 'Register customer');
    await runOperation(op);
    return Boolean(currentCustomerId);
  }
  return false;
}

function roleOperations(role) {
  if (role === 'Customer') {
    return operations.filter(o =>
      ['Accounts & Wallet', 'Payment Processing', 'Notifications'].includes(o.group)
      && !/admin|development only|agent/i.test(o.title)
      && !['Register customer', 'List all customers (admin)', 'Upgrade verification (admin)', 'Credit agent commission'].includes(o.title)
    );
  }
  if (role === 'Agent') {
    return operations.filter(o =>
      ['Accounts & Wallet', 'Payment Processing', 'Fees & Commission', 'Notifications'].includes(o.group)
      && !/admin|development only/i.test(o.title)
      && !['Register customer', 'List all customers (admin)', 'View customer profile', 'Update customer profile', 'Upgrade verification (admin)', 'Top up wallet', 'Calculate fee', 'View fee rules', 'Credit agent commission'].includes(o.title)
    );
  }
  if (role === 'Admin') {
    // Admin receives management and oversight actions only. Customer-facing
    // wallet, payment and notification operations stay out of this menu.
    const adminTitles = new Set([
      'Create Agent',
      'List all customers (admin)',
      'View customer profile',
      'Update customer profile',
      'Upgrade verification (admin)',
      'Browse active billers & services',
      'View biller details',
      'Create biller',
      'Update biller',
      'Disable biller',
      'Create service',
      'Update service',
      'Disable service',
      'Create fee rule',
      'Update fee rule',
      'Create promotion',
      'Update promotion',
      'View daily limits',
      'Update daily limit',
      'View fee rules',
      'Import settlement file',
      'List settlement files',
      'Run reconciliation',
      'View reconciliation report',
      'Review reconciliation difference'
    ]);
    return operations.filter(o => adminTitles.has(o.title));
  }
  return operations.filter(o => true);
}

async function selectMenu(title, items) {
  while (true) {
    console.log(`\n========== ${title} ==========`);
    items.forEach((x, i) => console.log(`${i + 1}. ${x.title}`));
    console.log('0. Back');
    const n = Number(await ask('Choose an operation'));
    if (n === 0) return;
    if (!Number.isInteger(n) || n < 1 || n > items.length) {
      console.log('Invalid choice.');
      continue;
    }
    await runOperation(items[n - 1]);
    await pause();
  }
}

async function roleSession(role) {
  currentRole = role;
  if (role === 'Customer') {
    const ok = await chooseCustomerOrRegister();
    if (!ok) return;
  } else if (role === 'Agent') {
    if (!currentAgentId) {
      currentAgentId = await ask('Agent account ID (full UUID)', '');
      if (!UUID_RE.test(currentAgentId)) { console.log('Invalid Agent ID. Use the full UUID created by Admin, not a short value such as B.'); currentAgentId = ''; return; }
    }
    console.log('Agent selected for this session. The ID will not be requested again.');
  } else if (role === 'Admin') {
    console.log('Admin menu opened. Admin ID will only be requested when an operation requires it.');
  }

  if (role === 'Agent') {
    while (true) {
      console.log('\n========== PAYLINK AGENT PORTAL ==========');
      console.log('1. My Wallet – Balance & History');
      console.log('2. Top Up My Wallet');
      console.log('3. Top Up Customer Wallet');
      console.log('4. Inquire about Customer Bill');
      console.log('5. Pay Bill for Customer');
      console.log('6. Check My Payment Status');
      console.log('7. My Commissions');
      console.log('8. My Processed Payments');
      console.log('0. Back to role selection');
      const choice = Number(await ask('Choose an operation'));
      if (choice === 0) return;
      if (choice < 1 || choice > 8 || !Number.isInteger(choice)) { console.log('Invalid choice.'); continue; }
      await runAgentOperation(choice);
      await pause();
    }
  }

  const items = roleOperations(role);
  const groups = [...new Set(items.map(o => o.group))];
  while (true) {
    console.log(`\n========== ${role.toUpperCase()} MENU ==========`);
    if (role === 'Customer' && currentCustomer) {
      console.log(`Current customer: ${currentCustomer.name} | ${currentCustomer.phone || ''}`);
    }
    groups.forEach((g, i) => console.log(`${i + 1}. ${g}`));
    console.log(`${groups.length + 1}. Switch ${role === 'Customer' ? 'customer' : 'account'}`);
    console.log('0. Exit CLI');
    const n = Number(await ask('Choose'));
    if (n === 0) { rl.close(); process.exit(0); }
    if (n >= 1 && n <= groups.length) {
      const group = groups[n - 1];
      await selectMenu(group, items.filter(o => o.group === group));
    } else if (n === groups.length + 1) {
      if (role === 'Customer') {
        await chooseCustomerOrRegister();
      } else if (role === 'Agent') {
        const nextAgentId = await ask('New Agent account ID (full UUID)', currentAgentId);
        if (UUID_RE.test(nextAgentId)) currentAgentId = nextAgentId;
        else console.log('Invalid Agent ID. Enter the full UUID.');
      } else {
        actorId = await ask('New Admin account ID', actorId);
      }
    } else console.log('Invalid choice.');
  }
}

async function main() {
  console.log('\n========================================');
  console.log('          PAYLINK USER-FRIENDLY CLI');
  console.log('========================================');
  console.log(`API: ${baseUrl}`);
  console.log('This CLI is a demo client; role selection does not add backend authentication.');
  while (true) {
    console.log('\n========== SELECT ROLE ==========');
    console.log('1. Customer');
    console.log('2. Agent');
    console.log('3. Admin');
    console.log('0. Exit');
    const n = Number(await ask('Choose your role'));
    if (n === 0) break;
    if (n === 1) await roleSession('Customer');
    else if (n === 2) await roleSession('Agent');
    else if (n === 3) await roleSession('Admin');
    else console.log('Invalid choice.');
  }
  rl.close();
}
main().catch(e=>{ console.error(e); rl.close(); process.exitCode=1; });