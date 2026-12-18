# Android setup

1. Install Android SDK Platform-Tools and ensure `adb` is on `PATH`.
2. Install scrcpy and ensure `scrcpy` is on `PATH`.
3. On the phone, open Settings → About phone and tap Build number seven times.
4. Enable Developer options → USB debugging.
5. Connect by USB, unlock the phone, and approve the RSA authorization prompt.
6. Confirm with `adb devices`; the device should show state `device`, not `unauthorized`.

## Optional Wi-Fi ADB

On a trusted private network, connect by USB and run `adb tcpip 5555`, then disconnect USB and run `adb connect PHONE_IP:5555`. USB remains the recommended first-run path.

## Troubleshooting

- `command not found`: install the tool or add its directory to `PATH`.
- `unauthorized`: unlock the phone and accept the debugging prompt.
- `offline`: reconnect USB and use a data cable.
- scrcpy exits: verify authorization and start it manually to inspect its error output.
