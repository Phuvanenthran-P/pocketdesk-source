'use strict';
function securityHeaders(req,res,next){
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
  const configuredConnect = (process.env.CSP_CONNECT_ORIGINS || '').split(',').map((value) => value.trim()).filter((value) => /^https?:\/\//.test(value) || /^wss?:\/\//.test(value))
  const websocketOrigins = configuredConnect.flatMap((value) => {
    try {
      const origin = new URL(value)
      if (origin.protocol === 'https:') origin.protocol = 'wss:'
      else if (origin.protocol === 'http:') origin.protocol = 'ws:'
      else return []
      return [origin.origin]
    } catch {
      return []
    }
  })
  const connectSources = [...new Set(["'self'", 'http://127.0.0.1:8787', 'ws://127.0.0.1:8787', ...configuredConnect, ...websocketOrigins])].join(' ')
  res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src " + connectSources + "; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'")
  res.setHeader('Cache-Control','no-store')
  if (req.secure || req.headers['x-forwarded-proto']==='https') res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains')
  next()
}
module.exports={securityHeaders};
