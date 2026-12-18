'use strict';
class Authorization { constructor() { this.sessions = new Map(); } approve(sessionId, token) { this.sessions.set(sessionId, token); } revoke(sessionId) { this.sessions.delete(sessionId); } isAuthorized(sessionId, token) { return this.sessions.get(sessionId) === token; } }
module.exports = { Authorization };
