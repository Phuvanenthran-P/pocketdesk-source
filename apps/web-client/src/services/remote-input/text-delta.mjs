export function insertedText(previousValue, nextValue) {
  if (typeof previousValue !== 'string' || typeof nextValue !== 'string' || previousValue === nextValue) return ''

  let prefixLength = 0
  const prefixLimit = Math.min(previousValue.length, nextValue.length)
  while (prefixLength < prefixLimit && previousValue[prefixLength] === nextValue[prefixLength]) {
    prefixLength += 1
  }

  let suffixLength = 0
  while (
    suffixLength < previousValue.length - prefixLength &&
    suffixLength < nextValue.length - prefixLength &&
    previousValue[previousValue.length - suffixLength - 1] === nextValue[nextValue.length - suffixLength - 1]
  ) {
    suffixLength += 1
  }

  return nextValue.slice(prefixLength, nextValue.length - suffixLength)
}
