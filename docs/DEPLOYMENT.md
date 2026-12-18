# Hosted site and Windows installer

## Product flow

1. The free hosted service serves the public Windows installer page at `/` and mobile viewer at `/react-viewer`.
2. A tagged GitHub Actions workflow builds `PocketDesk-Setup.exe` in the private source repository and publishes only the installer to a separate public downloads-only GitHub repository.
3. `/download` redirects to the latest release artifact.
4. The installed Windows app serves its local network and capture APIs on loopback, while its pairing WebSocket connects to the public HTTPS/WSS signaling service.
5. Pairing QR codes always use the configured public viewer URL, so they do not depend on the laptop's changing IP address.
6. Screen media uses WebRTC between the laptop and phone. STUN is configured by default; TURN may be required for restrictive networks.

## Render free deployment

The repository includes a `render.yaml` Blueprint and a Dockerfile that builds the mobile web client and runs the signaling service, viewer route, and download page together.

The handoff artifact `release/PocketDesk-Deploy.zip` contains the source tree plus the current Windows installer, without local dependency caches or intermediate build output. Extract it and push the contents to a **private** GitHub repository. The installer is also included at `release/PocketDesk-Setup.exe`; the root `.gitignore` keeps it out of the source repository.

1. Create a private GitHub repository for the source and a separate **public, binary-only** repository such as `pocketdesk-downloads`. Give the public repository a README/initial commit so GitHub Releases can be created there.
2. Connect your GitHub account to Render, create a new Blueprint from the private source repository, and review the `pocketdesk` web service.
3. When prompted for `DOWNLOADS_REPOSITORY`, enter the public repository as `owner/pocketdesk-downloads`.
4. Deploy and verify `/`, `/react-viewer`, `/api/health`, and `/download`.
5. In the private source repository Settings → Secrets and variables → Actions → Variables, add:
   - `SIGNALING_URL=https://pocketdesk.onrender.com`
   - `VIEWER_URL=https://pocketdesk.onrender.com`
   - `DOWNLOADS_REPOSITORY=owner/pocketdesk-downloads`
6. Add the `DOWNLOADS_TOKEN` Actions secret. It must be a GitHub token limited to the public downloads repository with Contents write access.
7. Push a tag such as `v1.0.0`. The workflow runs tests and lint, builds the installer, and publishes only the EXE to the public downloads repository.

If a custom domain is used, update `ALLOWED_ORIGINS`, `CSP_CONNECT_ORIGINS`, `VITE_SIGNALING_URL`, `SIGNALING_URL`, and `VIEWER_URL` to that HTTPS origin, then redeploy and rebuild the installer.

## Free-tier behavior and state

The free service can sleep while idle and may restart. A cold start delays the first viewer connection. Pairing and approved-session maps currently live in process memory; a server restart loses active pairings, so the desktop owner must generate a new QR code. No user files or screen recordings are stored by the signaling service. For uninterrupted availability or reconnects across server restarts, move to an always-on service and persistent session storage.

## Security and release notes

- Keep the signaling service on HTTPS/WSS and set `ALLOWED_ORIGINS` to the exact public viewer origin.
- The desktop host token is stored in the desktop browser session storage; the server retains only its digest for host recovery.
- Keep the source repository private. The separate downloads repository and its installer releases must be public for anonymous installer downloads; do not commit source code there.
- Configure short-lived TURN credentials in `ICE_SERVERS_JSON` where direct WebRTC connectivity fails. Keep TURN secrets out of source and image build arguments.
- The generated NSIS installer is unsigned unless code-signing credentials and signing configuration are added. Windows SmartScreen may warn users about an unsigned installer.
- ADB and scrcpy remain system dependencies for USB-based Android mirroring. The primary mobile-to-Windows remote desktop flow is included in the installer.

## Verification

Run `npm test`, `npm --prefix apps/web-client run lint`, and `npm run build:web`. On Windows, set `SIGNALING_URL` and `VIEWER_URL`, then run `npm ci --prefix apps/desktop` and `npm --prefix apps/desktop run build:installer`. Test the deployed URL and the installer on a clean Windows machine before release.
