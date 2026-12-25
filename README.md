# PocketDesk

PocketDesk is an open-source Windows desktop host with a browser-based mobile viewer. Pair a phone with a one-time QR code or credential, approve the phone on Windows, share the display, and optionally enable touch and keyboard control.

## Features

- Windows desktop host built with Electron.
- Mobile viewer that runs in a phone browser; no mobile install is required.
- One-time pairing credentials, host approval, and separate remote-control permission.
- WebRTC screen media and WebSocket signaling.
- Windows input bridge for touch, pointer, scroll, and keyboard events.
- Optional Android USB device support through ADB and scrcpy.

## Security and privacy

Only pair devices you recognize. Pairing credentials are temporary. Screen sharing and remote control require separate host actions. WebRTC carries screen media between peers; the signaling service coordinates pairing and connection negotiation and does not save screen recordings or user files. TURN infrastructure, when configured, may relay media traffic.

Keep deployment credentials in provider-managed secrets. Never commit .env files, TURN passwords, GitHub tokens, signing certificates, or private keys. See SECURITY.md to report a vulnerability privately.

## Requirements

- Windows 10 or 11 x64 to build or run the desktop host.
- Node.js 22 LTS recommended, with npm.
- .NET SDK 8 for building the Windows input bridge and installer.
- A hosted HTTPS service for phone pairing and signaling. See the deployment guide.
- A current mobile browser. A camera is needed to scan the QR code; the complete credential can also be entered manually.
- ADB and scrcpy are optional and only needed for the USB Android features.

## Build the Windows installer

Open PowerShell at the repository root. Set the public service URL for your deployment, then install and build:

    $env:SIGNALING_URL = 'https://your-service.onrender.com'
    $env:VIEWER_URL = 'https://your-service.onrender.com'
    npm ci
    npm ci --prefix apps/web-client
    npm ci --prefix apps/desktop
    npm --prefix apps/desktop run build:installer

The installer is written to release/PocketDesk-Setup.exe. The build creates local generated files under apps/desktop/packaged-resources/, apps/web-client/dist/, and native/windows-input/bin/; these are ignored by Git.

## Checks

    npm test
    npm --prefix apps/web-client run lint
    npm run build:web

The browser E2E suite uses emulated devices, generated screen media, and a stubbed native input bridge. It does not replace physical Windows and Android acceptance testing. Read tests/README.md and tests/acceptance/MANUAL_TEST_PLAN.md before claiming hardware support.

## Deploy the hosted viewer and signaling service

The render.yaml Blueprint deploys the web service, mobile viewer, and download page. It reads the service's own Render URL for same-origin configuration. The download route needs a separate public repository for installer releases. See docs/DEPLOYMENT.md for Render and GitHub Actions setup.

Render's free service can sleep and restart. In-memory pairing state is lost on restart, so the host may need to generate a fresh pairing code. Restrictive networks may require a TURN server. The Windows NSIS installer is unsigned by default and may trigger a SmartScreen warning.

## Project documents

- Deployment guide: docs/DEPLOYMENT.md
- Signaling and input protocol: docs/PROTOCOL.md
- Optional Android USB setup: tools/android/README.md
- Contributing: CONTRIBUTING.md
- Security reporting: SECURITY.md

## License

PocketDesk source code is licensed under the MIT License. Third-party packages and assets remain under their own licenses; see their package metadata and notices.
