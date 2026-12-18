# Manual acceptance checklist

## Windows host and Android viewer

- Launch the installed desktop application and confirm its Home, Devices, Network, Security, and Settings pages render.
- Confirm network status reports an address reachable from the phone on the same trusted Wi-Fi network.
- Generate a pairing code in the desktop app, scan the QR code on Android, and confirm the viewer page loads.
- Confirm an invalid credential is rejected and a valid request waits for desktop approval.
- Approve the viewer and confirm video starts in the phone browser.
- In landscape, enter full screen and confirm the video fills the available screen. Exit full screen and verify the page remains responsive.
- Enable remote control. Verify pointer movement, left/right click, scroll, text entry into a laptop text field, Backspace, Enter, Tab, arrows, Delete, Home, End, and Page Up/Down.
- Confirm ordinary taps do not focus the mobile keyboard, while tapping a laptop text field does.
- Disconnect the phone during a held click or key and confirm inputs are released.
- Reconnect the host signaling socket and confirm the viewer remains paired. Verify a viewer credential cannot resume the host role.
- Revoke an approved viewer and confirm its credential stops working; rotate the one-time pairing credential and approve a fresh request.
- Restart the desktop app and verify host recovery with the stored host credential.
- Confirm Android device detection and scrcpy start/stop after authorizing USB debugging when those features are included in the release build.

Record each hardware and operating-system check as pass, fail, or skipped. Skipped checks are not passes. Automated test and build results are reported separately from physical-device acceptance.
