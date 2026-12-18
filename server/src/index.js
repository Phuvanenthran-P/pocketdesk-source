'use strict';
const { createServer } = require('./create-server')
const config = require('./config/environment')
const { server } = createServer({ ...config, serveWeb: process.env.SERVE_WEB !== 'false' })

server.on('error', error => {
  console.error('[SERVER] Startup/runtime error:', error)
  process.exitCode = 1
})

server.listen(config.port, config.host, () => {
  console.log(`PocketDesk server listening on ${config.host}:${config.port}`)
})

const shutdown = signal => {
  console.log(`[SERVER] ${signal} received; shutting down`)
  server.close(error => {
    if (error) {
      console.error('[SERVER] Shutdown error:', error)
      process.exitCode = 1
    }
    process.exit()
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
