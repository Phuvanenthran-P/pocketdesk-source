export function mapViewerPointer(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  videoWidth: number,
  videoHeight: number,
  fit?: 'contain' | 'fill'
): { x: number; y: number } | null
