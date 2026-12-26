// Preserve the published value when a source has supplied a malformed number.
// The check matches valid_abn in scripts/build_evidence_layers.py. Passing it
// alone cannot establish who owns an ABN or its registration status.
export function publishedAbn(value) {
  const number = String(value ?? '').replace(/\s/g, '')
  if (!number) return null
  const parts = number.match(/^(\d{2})(\d{3})(\d{3})(\d{3})$/)
  if (!parts) return {text: value + ' · An ABN must have 11 digits.', valid: false}
  const digits = Array.from(number, Number)
  digits[0] -= 1
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19]
  const sum = digits.reduce((total, digit, i) => total + digit * weights[i], 0)
  if (sum % 89 !== 0) return {text: value + ' · This number fails the ABN checksum.', valid: false}
  return {text: parts.slice(1).join(' '), valid: true, number}
}
