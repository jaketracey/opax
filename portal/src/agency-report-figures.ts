// The export numbers figures in document order. The web page groups them by
// subject and the tools can rank or filter them, so use the original ID.
export function agencyFigureAnchor(report: unknown, id: unknown): string {
  if (typeof report !== 'string' || typeof id !== 'string') return ''
  const [parent, number, extra] = id.split('#')
  return parent === report && extra === undefined && /^[1-9]\d*$/.test(number) ? 'figure-' + number : ''
}

// A document can contain both scanned pages and ordinary PDF text. Agreement
// between OCR readers alone does not establish a check against the page image.
export function scanSource(extraction: unknown): 'image-checked' | 'ocr' | null {
  if (!extraction || typeof extraction !== 'object' || !('method' in extraction) || extraction.method !== 'ocr') return null
  const check = 'check' in extraction && extraction.check
  return check === 'page_image_checked' || check === 'both_readers_agree_and_page_image_checked' ? 'image-checked' : 'ocr'
}
