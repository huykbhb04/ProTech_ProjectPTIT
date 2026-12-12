// Builds a hidden <form method="POST"> from a gateway's signed field set and
// submits it immediately — used for SePay, whose checkout needs a real POST
// (unlike VNPay/MoMo, which redirect via a plain GET payUrl).
export const submitCheckoutForm = (checkoutUrl, formFields) => {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = checkoutUrl;
    Object.entries(formFields || {}).forEach(([key, value]) => {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = key;
        input.value = value;
        form.appendChild(input);
    });
    document.body.appendChild(form);
    form.submit();
};
