async function refundBannerPayment(connection, request) {
    const [payment] = await connection.execute(
        `UPDATE listing_payments SET status = 'refunded'
         WHERE payment_type = 'banner_ad' AND reference_id = ?
           AND user_id = ? AND amount = ? AND status IN ('pending', 'completed')`,
        [request.request_id, request.landlord_id, request.fee_paid]
    );
    if (payment.affectedRows !== 1) {
        throw new Error('Chưa đối chiếu được giao dịch gốc của Banner. Vui lòng kiểm tra lịch sử thanh toán.');
    }

    await connection.execute('UPDATE users SET wallet_balance = wallet_balance + ? WHERE user_id = ?',
        [request.fee_paid, request.landlord_id]);
    await connection.execute(
        `INSERT INTO listing_payments (user_id, listing_id, amount, payment_method, payment_type, reference_id, status)
         VALUES (?, ?, ?, 'wallet', 'banner_refund', ?, 'completed')`,
        [request.landlord_id, request.listing_id, request.fee_paid, request.request_id]
    );
}

module.exports = { refundBannerPayment };
