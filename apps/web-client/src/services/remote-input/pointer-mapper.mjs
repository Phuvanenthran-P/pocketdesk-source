export function mapViewerPointer(clientX, clientY, rect, videoWidth, videoHeight, fit = 'contain') {
  if (
    !Number.isFinite(clientX) || !Number.isFinite(clientY) ||
    !Number.isFinite(videoWidth) || !Number.isFinite(videoHeight) ||
    videoWidth <= 0 || videoHeight <= 0 || rect.width <= 0 || rect.height <= 0
  ) return null

  if (fit === 'fill') {
    const x = (clientX - rect.left) / rect.width
    const y = (clientY - rect.top) / rect.height
    if (x < 0 || x > 1 || y < 0 || y > 1) return null
    return { x, y }
  }

  const scale = Math.min(rect.width / videoWidth, rect.height / videoHeight)
  const drawnWidth = videoWidth * scale
  const drawnHeight = videoHeight * scale
  const x = (clientX - (rect.left + (rect.width - drawnWidth) / 2)) / drawnWidth
  const y = (clientY - (rect.top + (rect.height - drawnHeight) / 2)) / drawnHeight
  if (x < 0 || x > 1 || y < 0 || y > 1) return null
  return { x, y }
}
