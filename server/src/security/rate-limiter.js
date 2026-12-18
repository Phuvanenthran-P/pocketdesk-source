'use strict';
class RateLimiter { constructor(limit=60, windowMs=1000) { this.limit=limit; this.windowMs=windowMs; this.buckets=new Map(); } allow(id) { const now=Date.now(), b=this.buckets.get(id)||{at:now,count:0}; if(now-b.at>=this.windowMs){b.at=now;b.count=0;} b.count++; this.buckets.set(id,b); return b.count<=this.limit; } }
module.exports = { RateLimiter };
