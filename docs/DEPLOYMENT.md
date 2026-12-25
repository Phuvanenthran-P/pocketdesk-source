# Deploy PocketDesk

PocketDesk uses a hosted HTTPS service for the installer page, mobile viewer, and WebSocket signaling. The Windows app connects to the public service; phone pairing does not depend on the laptop's changing IP address.

## 1. Prepare the public source repository

Create a public GitHub repository for this source tree and push the project. Keep the repository's GitHub Actions secrets and Render environment credentials in their provider settings. Do not add tokens, signing keys, TURN credentials, or .env files to the repository.

The Windows release workflow publishes the installer to a separate public downloads repository. This keeps the source and installer release histories separate while allowing anonymous downloads.

## 2. Create the Render service

1. Connect GitHub to Render and create a Blueprint from the public source repository.
2. Review the pocketdesk web service from render.yaml and deploy it.
3. Set DOWNLOADS_REPOSITORY to owner/repository for the public installer-download repository. The download route returns a not-ready response until that repository has a release containing PocketDesk-Setup.exe.
4. Check the service root, /react-viewer/, and /api/health after deployment.

The Blueprint references the Render service's own external URL for its same-origin settings. If you change the service name or add a custom domain, sync the Blueprint and verify the domain and viewer route again.

## 3. Configure Windows releases

In the source repository, open Settings → Secrets and variables → Actions → Variables and add:

- SIGNALING_URL: the service root, for example https://your-service.onrender.com.
- VIEWER_URL: the same service root. The app adds /react-viewer/ when it creates the QR code.
- DOWNLOADS_REPOSITORY: owner/repository for the public downloads repository.

Add DOWNLOADS_TOKEN under Actions → Secrets. Use a fine-grained token restricted to the downloads repository with Contents: Read and write. Never put the token in source files or send it in an issue.

Push a version tag such as v1.0.0 to run the Windows release workflow. It runs the configured checks, builds the installer, and uploads PocketDesk-Setup.exe to a GitHub Release in the downloads repository. Then verify /download on the hosted service.

## 4. Build locally

From Windows PowerShell at the repository root:

    $env:SIGNALING_URL = 'https://your-service.onrender.com'
    $env:VIEWER_URL = 'https://your-service.onrender.com'
    npm ci
    npm ci --prefix apps/web-client
    npm ci --prefix apps/desktop
    npm --prefix apps/desktop run build:installer

The output is release/PocketDesk-Setup.exe. The NSIS installer is unsigned by default. Windows may show a SmartScreen warning until a trusted signing certificate is configured.

For a Microsoft Store MSIX build, replace the package identity and publisher settings with values registered to your own Partner Center account.

## Network behavior and limits

- The viewer and signaling service use HTTPS and WSS.
- WebRTC attempts a direct peer connection using the default STUN configuration. Some networks require a TURN service. Inject short-lived TURN credentials through environment configuration; do not store credentials in this repository.
- Pairing and approved-session state is held in process memory. A server restart ends active sessions; generate a fresh code.
- Render free services can sleep while idle, which delays the next request.
- No screen recordings or user files are stored by the signaling service. If TURN is configured, media may pass through that relay provider.
- Optional Android USB features require ADB/scrcpy, Android USB debugging, a cable, and approval of the Android RSA prompt.
