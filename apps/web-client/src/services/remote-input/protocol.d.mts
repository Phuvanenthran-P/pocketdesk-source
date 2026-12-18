export type PointerMoveMessage = {
  version: 1
  type: 'pointer-move'
  x: number
  y: number
}

export type PointerButtonMessage = {
  version: 1
  type: 'pointer-button'
  button: 'left' | 'right'
  pressed: boolean
}

export type TextInputMessage = {
  version: 1
  type: 'text-input'
  text: string
}

export type ViewerInputMessage = PointerMoveMessage | PointerButtonMessage | TextInputMessage

export type HostControlStateMessage = {
  version: 1
  type: 'control-state'
  enabled: boolean
  textFieldFocused?: boolean
}

export const REMOTE_INPUT_PROTOCOL_VERSION: 1
export const REMOTE_INPUT_MAX_MESSAGE_LENGTH: 4096
export const REMOTE_TEXT_MAX_LENGTH: 1000
export function parseViewerInputMessage(raw: unknown): ViewerInputMessage | null
export function parseHostControlState(raw: unknown): HostControlStateMessage | null
export function createHostControlState(enabled: unknown, textFieldFocused?: boolean): string | null
export function createViewerPointerMove(x: number, y: number): string | null
export function createViewerPointerButton(button: 'left' | 'right', pressed: boolean): string | null
export function createViewerKey(key: string, pressed: boolean): string | null
export function createViewerText(text: string): string | null
export function createViewerWheel(delta: number): string | null
