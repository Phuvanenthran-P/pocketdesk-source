'use strict';
const crypto=require('node:crypto');
class SessionService { constructor(){this.sessions=new Map();} create(){const id=crypto.randomUUID(); const s={id,createdAt:Date.now(),clients:new Set()};this.sessions.set(id,s);return s;} get(id){return this.sessions.get(id);} remove(id){this.sessions.delete(id);} }
module.exports={SessionService};
