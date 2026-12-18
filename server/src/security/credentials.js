'use strict';
const crypto = require('node:crypto');
function token(bytes=24) { return crypto.randomBytes(bytes).toString('base64url'); }
function code() { return String(crypto.randomInt(100000, 1000000)); }
module.exports = { token, code };
