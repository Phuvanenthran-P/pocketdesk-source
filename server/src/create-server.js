'use strict';

const path = require('node:path');
const express = require('express');
const http = require('node:http');
const { PairingService } = require('./services/pairing-service');
const { SessionService } = require('./services/session-service');
const routes = require('./http/routes');
const { attachWebSocketServer } = require('./websocket/websocket-server');
const { securityHeaders } = require('./security/transport-config');
const { isAllowedOrigin } = require('./security/origin-validator');

function createServer(config = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '32kb' }));

  const pairing = new PairingService(config.pairingTtlMs);
  const sessions = new SessionService();
  app.get('/download', (_req, res) => {
    const target = process.env.DESKTOP_DOWNLOAD_URL || (process.env.DOWNLOADS_REPOSITORY
      ? `https://github.com/${process.env.DOWNLOADS_REPOSITORY}/releases/latest/download/PocketDesk-Setup.exe`
      : null);
    if (!target) return res.status(503).send('The Windows installer has not been published yet.');
    try {
      const url = new URL(target);
      if (url.protocol !== 'https:' || url.hostname !== 'github.com') return res.status(500).send('The configured installer URL is invalid.');
      return res.redirect(302, url.toString());
    } catch {
      return res.status(500).send('The configured installer URL is invalid.');
    }
  });

  app.use('/api', routes({ pairing, network: require('./http/network-route') }));
  const webRoot = config.webRoot || path.resolve(__dirname, '../../apps/web-client/dist');
  const downloadRoot = config.downloadRoot || path.resolve(__dirname, '../../deploy/site');
  if (config.serveWeb !== false) {
      app.get('/react-viewer', (req, res) => {
      const query = req.url.slice('/react-viewer'.length);
      res.redirect(308, `/react-viewer/${query}`);
    });
    app.use('/react-viewer', express.static(webRoot, { index: 'index.html', fallthrough: true }));
    app.get('/react-viewer/*', (req, res, next) => res.sendFile(path.join(webRoot, 'index.html'), (error) => error ? next() : undefined));
    app.use(express.static(downloadRoot, { index: 'index.html', fallthrough: true }));
    app.get('/', (req, res, next) => res.sendFile(path.join(downloadRoot, 'index.html'), (error) => error ? next() : undefined));
  }

  const server = http.createServer(app);
  const wss = attachWebSocketServer(server, {
    pairing,
    sessions,
    iceServers: config.iceServers,
    iceTransportPolicy: config.iceTransportPolicy,
    verifyClient: ({ origin }) => isAllowedOrigin(origin, config.allowedOrigins || []),
  });
  return { app, server, wss, pairing, sessions };
}

module.exports = { createServer };
