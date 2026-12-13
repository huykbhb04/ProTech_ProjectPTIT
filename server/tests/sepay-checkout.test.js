'use strict';

// SePay signs the checkout fields in a fixed order and posts them as a form:
// https://developer.sepay.vn/en/cong-thanh-toan/API/don-hang/form-thanh-toan

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.SEPAY_ENV = 'sandbox';
process.env.SEPAY_MERCHANT_ID = 'SP-TEST-EXAMPLE';
process.env.SEPAY_SECRET_KEY = 'test-merchant-key';

const gateway = require('../src/services/paymentGateway');

test('checkout fields are signed and posted in the documented order', () => {
    const { checkoutUrl, formFields } = gateway.buildSepayCheckout({
        orderInvoiceNumber: 'TOPUP-7-1-ABC123',
        amount: 10000,
        orderDescription: 'Nap tien vi 7',
        successUrl: 'https://api.example.test/return',
        errorUrl: 'https://web.example.test/error',
        cancelUrl: 'https://web.example.test/cancel',
    });
    const documented = [
        'order_amount', 'merchant', 'currency', 'operation', 'order_description',
        'order_invoice_number', 'payment_method', 'success_url', 'error_url', 'cancel_url',
    ];

    assert.equal(checkoutUrl, 'https://pay-sandbox.sepay.vn/v1/checkout/init');
    assert.deepEqual(Object.keys(formFields), [...documented, 'signature']);
    assert.equal(formFields.merchant, 'SP-TEST-EXAMPLE');
    assert.equal(formFields.operation, 'PURCHASE');

    const signed = documented.map(field => `${field}=${formFields[field]}`).join(',');
    assert.equal(formFields.signature, crypto.createHmac('sha256', 'test-merchant-key').update(signed).digest('base64'));
});

test('optional addresses that are not given are left out of the form', () => {
    const { formFields } = gateway.buildSepayCheckout({ orderInvoiceNumber: 'A-1', amount: 10000 });
    assert.deepEqual(Object.keys(formFields), [
        'order_amount', 'merchant', 'currency', 'operation', 'order_description',
        'order_invoice_number', 'payment_method', 'signature',
    ]);
});
