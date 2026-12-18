'use strict';
const { PROTOCOL_VERSION } = require('./protocol-version');
const TYPES = Object.freeze({ PAIRING_REQUEST:'pairing.request', PAIRING_APPROVAL:'pairing.approval', PAIRING_REJECTION:'pairing.rejection', SESSION_START:'session.start', SESSION_STOP:'session.stop', SESSION_STATUS:'session.status', DISCONNECT:'disconnect', REVOKE:'revoke', OFFER:'webrtc.offer', ANSWER:'webrtc.answer', ICE:'webrtc.ice', INPUT:'input', RELEASE_ALL:'input.release-all' });
function envelope(type, sessionId, payload = {}, sequence = 0) { if (!Object.values(TYPES).includes(type)) throw new Error('unknown message type'); return { version: PROTOCOL_VERSION, type, sessionId, sequence, timestamp: Date.now(), payload }; }
module.exports = { TYPES, envelope };
