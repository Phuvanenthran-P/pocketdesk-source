# Contributing

Thanks for helping improve PocketDesk. Contributions are welcome through issues and pull requests.

## Before opening a pull request

1. Describe the problem and the user-visible change.
2. Keep changes focused. Avoid committing generated installers, dependency folders, pairing credentials, personal data, or .env files.
3. Run the relevant checks from the project root:

       npm test
       npm --prefix apps/web-client run lint
       npm run build:web

4. For Windows input, Electron packaging, or Android USB changes, include the Windows environment and the hardware or emulator coverage you actually ran. Do not describe emulated tests as physical-device tests.
5. Include screenshots only when they show real application output. Redact pairing credentials and personal information.

## Change expectations

- Preserve the host approval step and the separate remote-control permission.
- Treat messages from the network and browser as untrusted input.
- Keep remote input behind the existing authorization and validation checks.
- Do not add secrets to source, build logs, test reports, or screenshots.
- Add or update tests for behavior changes when possible, and report any checks you could not run.

## Pull requests

Explain the change, list the checks run, and note deployment or migration steps. A maintainer will review the change before it is merged.
