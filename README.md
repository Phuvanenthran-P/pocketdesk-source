# PocketDesk

Installable Windows desktop host with a hosted mobile viewer and signaling service.

## Current implementation

- Electron desktop shell with ADB device detection and scrcpy lifecycle management.
- Bundled loopback Node service for local Windows network and device information.
- Hosted HTTPS download landing page and mobile viewer with WebSocket signaling, expiring pairing credentials, origin checks, and session routing.
- React/Vite desktop and mobile entry points with input-coordinate and WebRTC helpers.
- C# Windows `SendInput` bridge with a narrow JSON command boundary and input cleanup.

## Run

### Build a Windows installer

Set the public HTTPS endpoints and build the NSIS installer from Windows PowerShell:

```powershell
$env:SIGNALING_URL = 'https://pocketdesk.onrender.com'
$env:VIEWER_URL = 'https://pocketdesk.onrender.com'
npm ci --prefix apps/web-client
npm ci --prefix apps/desktop
npm --prefix apps/desktop run build:installer
```

The installer is written to `release/PocketDesk-Setup.exe`. It includes the Electron app, desktop UI, local backend, and self-contained Windows input bridge. Android USB control through ADB/scrcpy still requires those utilities on the Windows computer.

### Deploy the free hosted service

1. Push this source to a **private** GitHub repository and connect that repository to Render.
2. Create the Render Blueprint from `render.yaml` and set `DOWNLOADS_REPOSITORY` to a separate public repository containing installer releases only.
3. In the private source repository's Actions Variables, set `SIGNALING_URL`, `VIEWER_URL`, and `DOWNLOADS_REPOSITORY`.
4. Add the `DOWNLOADS_TOKEN` Actions secret with write access to the public downloads-only repository.
5. Push a version tag such as `v1.0.0`. The Windows workflow builds the installer in the private source repository and publishes only the EXE to the public downloads repository.
6. The hosted root page is the Windows download page. After installing and opening the app, generate its QR code; the QR opens the hosted `/react-viewer` page.

Render's free web service may sleep when idle and can restart. The first connection after sleep can take time, and in-memory pairing sessions are lost when the signaling process restarts; generate a fresh QR code if that happens. For always-on access or session continuity across restarts, use an always-on host and persistent session storage.

Enable Android Developer Options and USB debugging for ADB/scrcpy, connect the phone, and approve the RSA prompt. Remote desktop viewing uses the hosted signaling service; WebRTC media attempts a direct peer connection and needs TURN configuration on restrictive networks.

## Maintenance

- Deployment and hosting configuration: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- Signaling and input protocol: [docs/PROTOCOL.md](docs/PROTOCOL.md)
- Android USB setup for optional ADB/scrcpy control: [tools/android/README.md](tools/android/README.md)
- Run the release verification script from Windows PowerShell: `powershell -ExecutionPolicy Bypass -File scripts/verify-release.ps1`
- Manual hardware acceptance steps: [tests/acceptance/MANUAL_TEST_PLAN.md](tests/acceptance/MANUAL_TEST_PLAN.md)
