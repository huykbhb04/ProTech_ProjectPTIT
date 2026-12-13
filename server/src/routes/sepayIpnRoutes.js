const express = require('express');
const { receiveSepayIpn } = require('../controllers/sepayIpnController');

const router = express.Router();

// No login here: SePay authenticates with the X-Secret-Key header.
router.post('/sepay-ipn', receiveSepayIpn);

module.exports = router;
