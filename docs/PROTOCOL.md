# Signaling and input protocol

The desktop registers as a host over `/ws` and receives a six digit pairing code plus a one time pairing credential. A mobile viewer presents both credentials. The host must approve the request before a session is created. The server then issues separate credentials for host recovery and viewer reconnection; neither credential grants the other role.

The host creates the WebRTC offer and the viewer returns the answer. ICE candidates may travel in either direction. The signaling server checks message shapes and sender roles and limits each WebSocket to 256 KiB per message and 240 messages per second.

Remote input is sent over the established control data channel. The desktop accepts it only while the viewer is authorized, connected, screen capture is active, streaming is active, and remote control is enabled. Pointer coordinates are normalized to the captured screen. Keyboard and text payloads are bounded and validated before reaching the Windows input bridge.

File transfer is not part of the product.
