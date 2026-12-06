import { decodeHTMLStrict } from 'entities'

/** Readable labels shared with parli.ingest.remuneration_values. */
export const REMUNERATION_FIELD_LABELS = {
  base_salary: 'Base salary', bonuses: 'Bonuses', other_benefits: 'Other benefits',
  superannuation: 'Superannuation', long_service_leave: 'Long service leave',
  other_long_term: 'Other long-term benefits', termination: 'Termination',
  total: 'Total', band: 'Pay band', count: 'People', position: 'Position',
} as const
export type RemunerationField = keyof typeof REMUNERATION_FIELD_LABELS
const byLabel = new Map(Object.entries(REMUNERATION_FIELD_LABELS).map(([field, label]) => [label.toLowerCase(), field as RemunerationField]))

export interface RemunerationNote {
  text: string
  fields: RemunerationField[]
  reason: string
  blankFields: RemunerationField[]
  sourceUrl: string
  sourceLocation: string
}

/** Notes remain strings in the published checks array; no wire fields change. */
export function parseRemunerationNote(value: unknown): RemunerationNote | null {
  if (typeof value !== 'string') return null
  const colon = value.indexOf(': ')
  if (colon < 0) return null
  const fieldLabels = value.slice(0, colon).split(' / ')
  const fields = fieldLabels.map(label => byLabel.get(label.toLowerCase()))
  if (fields.some(field => field === undefined)) return null
  const body = value.slice(colon + 2), sourceAt = body.lastIndexOf(' Source: ')
  if (sourceAt < 0) return null
  const source = /^(https:\/\/\S+) \(([\s\S]*)\)\.$/.exec(body.slice(sourceAt + 9))
  if (!source) return null
  let reason = body.slice(0, sourceAt)
  const blankAt = reason.lastIndexOf(' Blank source cells: ')
  const blankLabels = blankAt < 0 ? [] : reason.slice(blankAt + 21).replace(/\.$/, '').split(' / ')
  const blankFields = blankLabels.map(label => byLabel.get(label.toLowerCase()))
  if (blankFields.some(field => field === undefined || !fields.includes(field))) return null
  if (blankAt >= 0) reason = reason.slice(0, blankAt)
  return { text: value, fields: fields as RemunerationField[], reason, blankFields: blankFields as RemunerationField[], sourceUrl: source[1], sourceLocation: source[2] }
}

export function remunerationNotes(checks: unknown): RemunerationNote[] {
  return (Array.isArray(checks) ? checks : []).map(parseRemunerationNote).filter((note): note is RemunerationNote => note !== null)
}

/** A zero-valued nil marker needs a cell caption, not another correction note. */
export function isNilRemunerationCell(value: unknown): boolean {
  return typeof value === 'string' && ['-', '–', '—', '−', '0-', '0 -'].includes(decodeHTMLStrict(value).replace(/\s+/g, ' ').trim())
}
