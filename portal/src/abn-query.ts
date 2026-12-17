// A complete number must not also retrieve a longer identifier by prefix.
export const ABN_DIGITS = /^\d{11}$/

// Published ABNs are indexed as strings of 11 digits. Keep the original query
// in links and inputs, and only fold the label and conventional 2-3-3-3 groups.
export function compactAbns(query: string): string {
  return query.replace(/(?<![\p{L}\p{N}])(?:abn\s*:?\s*)?(\d{2}(?:[\s-]+\d{3}){3}|\d{11})(?![\p{L}\p{N}])/giu,
    (_, number: string) => number.replace(/[\s-]/g, ''))
}
