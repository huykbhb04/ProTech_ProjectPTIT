import test from 'node:test';
import assert from 'node:assert/strict';

import { checkoutSource, isWebUrl, paymentResult } from '../src/lib/payment.js';

test('a signed checkout is posted as a form, a payment link is just opened', () => {
    const { html } = checkoutSource({ checkoutUrl: 'https://pay.example/init', formFields: { order_amount: 3000000, note: 'a "b" <c> & d' } });

    assert.match(html, /<form method="POST" action="https:\/\/pay\.example\/init">/);
    assert.match(html, /<input type="hidden" name="order_amount" value="3000000">/);
    assert.match(html, /value="a &quot;b&quot; &lt;c&gt; &amp; d"/);
    assert.match(html, /document\.forms\[0\]\.submit\(\)/);
    assert.deepEqual(checkoutSource({ payUrl: 'https://vnpay.example/pay?x=1' }), { uri: 'https://vnpay.example/pay?x=1' });
    assert.equal(checkoutSource({}), null);
});

test('the outcome is read from the page the gateway sends the tenant back to', () => {
    const page = 'https://smartproptech.site/payment/vnpay-return?scope=bill&txnRef=BILLPAY-1&status=';

    assert.equal(paymentResult(`${page}success&amount=100`), 'success');
    assert.equal(paymentResult(`${page}failed`), 'failed');
    assert.equal(paymentResult(`${page}error`), 'failed');
    assert.equal(paymentResult('http://localhost:5173/tenant/bills?orderId=BILLPAY-1-2&resultCode=0'), 'success');
    assert.equal(paymentResult('http://localhost:5173/tenant/bills?orderId=BILLPAY-1-2&resultCode=1006'), 'failed');
});

test('the server pages on the way there are left to load, since they record the payment', () => {
    assert.equal(paymentResult('https://api.example/api/bill-payments/vnpay-return?vnp_ResponseCode=00'), null);
    assert.equal(paymentResult('https://api.example/api/bill-payments/sepay-return?ref=BILLPAY-1'), null);
    assert.equal(paymentResult('https://pay.example/checkout'), null);
});

test('bank app links are told apart from web pages', () => {
    assert.equal(isWebUrl('https://pay.example'), true);
    assert.equal(isWebUrl('about:blank'), true);
    assert.equal(isWebUrl('intent://pay#Intent;scheme=bank;end'), false);
    assert.equal(isWebUrl('momo://app?action=pay'), false);
});
