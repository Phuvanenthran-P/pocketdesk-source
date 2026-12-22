export const REMOTE_INPUT_PROTOCOL_VERSION = 1
export const REMOTE_INPUT_MAX_MESSAGE_LENGTH = 4096
export const REMOTE_TEXT_MAX_LENGTH = 1000

const VIEWER_KEYS = new Set(['version', 'type', 'x', 'y', 'button', 'pressed', 'key', 'text', 'delta'])
const HOST_KEYS = new Set(['version', 'type', 'enabled', 'textFieldFocused'])

function hasOnlyKeys(value, allowedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  return Object.keys(value).every((key) => allowedKeys.has(key))
}

function parseObject(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > REMOTE_INPUT_MAX_MESSAGE_LENGTH) {
    return null
  }

  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function parseViewerInputMessage(raw) {
  const value = parseObject(raw)
  if (!hasOnlyKeys(value, VIEWER_KEYS) || value.version !== REMOTE_INPUT_PROTOCOL_VERSION) {
    return null
  }

  if (
    value.type === 'pointer-move' &&
    Object.keys(value).length === 4 &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.y) &&
    value.x >= 0 && value.x <= 1 &&
    value.y >= 0 && value.y <= 1
  ) {
    return { version: REMOTE_INPUT_PROTOCOL_VERSION, type: value.type, x: value.x, y: value.y }
  }

  if (
    value.type === 'pointer-button' &&
    Object.keys(value).length === 4 &&
    (value.button === 'left' || value.button === 'right') &&
    typeof value.pressed === 'boolean'
  ) {
    return {
      version: REMOTE_INPUT_PROTOCOL_VERSION,
      type: value.type,
      button: value.button,
      pressed: value.pressed,
    }
  }

  if (
    (value.type === 'key-down' || value.type === 'key-up') &&
    Object.keys(value).length === 3 &&
    typeof value.key === 'string' &&
    (value.key.length === 1 || ['Backspace', 'Delete', 'Enter', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Control', 'Alt', 'Shift', 'Meta'].includes(value.key))
  ) {
    return { version: REMOTE_INPUT_PROTOCOL_VERSION, type: value.type, key: value.key }
  }

  if (
    value.type === 'text-input' &&
    Object.keys(value).length === 3 &&
    typeof value.text === 'string' &&
    value.text.length > 0 &&
    value.text.length <= REMOTE_TEXT_MAX_LENGTH
  ) {
    return { version: REMOTE_INPUT_PROTOCOL_VERSION, type: 'text-input', text: value.text }
  }

  if (value.type === 'wheel' && Object.keys(value).length === 3 && Number.isFinite(value.delta) && Math.abs(value.delta) <= 1200) {
    return { version: REMOTE_INPUT_PROTOCOL_VERSION, type: value.type, delta: value.delta }
  }

  return null
}

export function parseHostControlState(raw) {
  const value = parseObject(raw)
  if (
    !hasOnlyKeys(value, HOST_KEYS) ||
    (Object.keys(value).length !== 3 && Object.keys(value).length !== 4) ||
    value.version !== REMOTE_INPUT_PROTOCOL_VERSION ||
    value.type !== 'control-state' ||
    typeof value.enabled !== 'boolean' ||
    (value.textFieldFocused !== undefined && typeof value.textFieldFocused !== 'boolean')
  ) {
    return null
  }

  return { version: REMOTE_INPUT_PROTOCOL_VERSION, type: 'control-state', enabled: value.enabled, textFieldFocused: value.textFieldFocused ?? false }
}

export function createHostControlState(enabled, textFieldFocused = false) {
  if (typeof enabled !== 'boolean') return null
  return JSON.stringify({
    version: REMOTE_INPUT_PROTOCOL_VERSION,
    type: 'control-state',
    enabled,
    textFieldFocused: Boolean(textFieldFocused),
  })
}

export function createViewerPointerMove(x, y) {
  const message = { version: REMOTE_INPUT_PROTOCOL_VERSION, type: 'pointer-move', x, y }
  return parseViewerInputMessage(JSON.stringify(message)) ? JSON.stringify(message) : null
}

export function createViewerPointerButton(button, pressed) {
  const message = { version: REMOTE_INPUT_PROTOCOL_VERSION, type: 'pointer-button', button, pressed }
  return parseViewerInputMessage(JSON.stringify(message)) ? JSON.stringify(message) : null
}

export function createViewerKey(key, pressed) {
  const message = { version: REMOTE_INPUT_PROTOCOL_VERSION, type: pressed ? 'key-down' : 'key-up', key }
  return parseViewerInputMessage(JSON.stringify(message)) ? JSON.stringify(message) : null
}

export function createViewerText(text) {
  const message = { version: REMOTE_INPUT_PROTOCOL_VERSION, type: 'text-input', text }
  return parseViewerInputMessage(JSON.stringify(message)) ? JSON.stringify(message) : null
}

export function createViewerWheel(delta) {
  const message = { version: REMOTE_INPUT_PROTOCOL_VERSION, type: 'wheel', delta }
  return parseViewerInputMessage(JSON.stringify(message)) ? JSON.stringify(message) : null
}
