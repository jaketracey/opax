import type { WritingFact } from './research-writing'

// Read the selected cell in agency_reports' citation. Other numbers in its
// supporting quote can belong to adjacent columns, including different years.
export function reportAmount(text: string) {
  const row = /^The (.+?) \((Cth|NSW|Vic|Qld|WA|SA|Tas|ACT|NT)\) (\d{4}(?:[-–]\d{2})?) report, page \d+(?: \([^)]+\))?, prints \$?([\d,]+(?:\.\d+)?) \((dollars|\$'000|\$ million)\) under "([^"]+)"(.*?): "/u.exec(text)
  if (!row) return
  const [, agency, , year, digits, unit, label, detail] = row
  const period = /(?:^|, )(\d{4}(?:[-–]\d{2})?)$/.exec(detail)?.[1] ?? year
  const scale = unit === "$'000" ? 3 : unit === '$ million' ? 6 : 0
  const amount = Number(digits.replaceAll(',', '') + 'e' + scale)
  if (!Number.isFinite(amount)) return
  return { agency, period, amount, label, detail, year, category: detail.startsWith(', expense category,') }
}

const contractValue = (text: string) => {
  const row = /^(.+?) disclosed (\$[\d,]+(?:\.\d+)?) for "(.+?)"(?: with .+?)? \(Published total contract value(?:, .+)?\)\.?$/i.exec(text)
  return row && { agency: row[1], amount: row[2], title: row[3] }
}

const spendingQuestion = (question: string) =>
  /\b(?:spend(?:ing|s)?|spent|expenditure|expenses?|costs?|money go(?:es|ing)?)\b/i.test(question)

export const expenseRanking = (question: string) =>
  spendingQuestion(question) && /\b(?:most|biggest|largest|highest|breakdown|categories|where)\b/i.test(question) &&
  !/\b(?:contracts?|grants?|donations?|advertising|suppliers?|elections?|campaigns?|cost of living)\b/i.test(question)

export const spendingGuidance = 'For agency spending, explain what the money was for. Compare expense categories for the same year. Keep totals and net balances separate from categories. Contract values describe commitments and cannot establish how much was paid in a year. If there is no complete breakdown, say that plainly and identify the largest comparable item you can substantiate, scoped to the records found. Skip unrelated figures, page numbers, column names and contract references unless requested. '

// Keep the original snippet for citations. Expose the selected value to the
// writer without inviting it to interpret an unlabelled neighbouring column.
export function reportEvidence(text: string) {
  const row = reportAmount(text)
  if (!row || !/column "/.test(row.detail)) return text
  return row.agency + ' (' + row.year + ' report), ' + row.label + row.detail + ': $' + row.amount.toLocaleString('en-AU', {maximumFractionDigits: 6})
}

const amountsFor = (facts: WritingFact[]) => facts.flatMap(f => {
  const amount = reportAmount(f.text)
  return amount ? [{ ...amount, id: f.id, page: f.source.url, column: /column "([^"]+)"/.exec(amount.detail)?.[1] }] : []
})

// Several tool calls may have returned the same cell. Compare only one
// actuals column for one agency. Sorting the reconciled rows here prevents
// the writer from treating a selected handful as a complete ranking.
export function expenseBreakdown(question: string, facts: WritingFact[]) {
  if (!expenseRanking(question) || /\b(?:compare|trend|each year|by year|over time|forecast|budgeted)\b/i.test(question)) return
  const amounts = amountsFor(facts).filter((r,i,rows) => rows.findIndex(other =>
    other.page === r.page && other.period === r.period && other.column === r.column &&
    other.label === r.label && other.amount === r.amount && other.agency === r.agency) === i)
  if (new Set(amounts.map(r => r.agency)).size !== 1) return
  // Require the line items to reconcile to the reported total on the same
  // page. A selection of categories alone cannot establish the largest.
  const totals = amounts.filter(r => /^total expenses\b/i.test(r.label)).sort((a,b) => b.period.localeCompare(a.period))
  for (const total of totals) {
    if (!total.column || !/\bactuals?\b/i.test(total.column)) continue
    const items = amounts.filter(r => r.category && r.period === total.period && r.page === total.page && r.column === total.column)
      .sort((a,b) => b.amount - a.amount)
    if (items.length < 2 || items[0].amount === items[1].amount || new Set(items.map(r => r.label)).size !== items.length ||
        items.reduce((sum, item) => sum + item.amount, 0) !== total.amount) continue
    return { total, items }
  }
}

// Only for a stopped writer with one agency and comparable figures.
// Never rank a contract against an annual expense or extrapolate to all spending.
export function spendingFallback(question: string, facts: WritingFact[]) {
  if (!expenseRanking(question) || !/\b(?:most|biggest|largest|highest)\b/i.test(question) ||
      /\b(?:who|supplier|vendor|paid to|top \d+|each|list|trend|compare|breakdown|by year)\b/i.test(question)) return
  const awards = facts.flatMap(f => {
    const contract = contractValue(f.text)
    return contract ? [{ ...contract, id: f.id }] : []
  })
  const amounts = amountsFor(facts)
  if (!amounts.length || new Set([...awards, ...amounts].map(r => r.agency)).size !== 1) return
  const breakdown = expenseBreakdown(question, facts)
  if (breakdown) {
    const { items, total } = breakdown
    const aud = (amount: number) => '$' + amount.toLocaleString('en-AU', {maximumFractionDigits: 6})
    return [
      {text: 'In ' + total.period + ', the largest expense category was “' + items[0].label + '” at ' + aud(items[0].amount) + '.', facts: [items[0].id]},
      {text: 'Total expenses were ' + aud(total.amount) + ' that year.', facts: [total.id]}
    ]
  }
  if (!awards.length) {
    const category = amounts.filter(r => r.category).sort((a,b) => b.period.localeCompare(a.period))[0]
    if (!category) return
    return [{
      text: 'The available figures don’t establish the largest expense category. In ' + category.period + ', the agency reported $' +
        category.amount.toLocaleString('en-AU', {maximumFractionDigits: 6}) + ' for “' + category.label + '”.',
      facts: [category.id]
    }]
  }
  const value = (row: typeof awards[number]) => Number(row.amount.replace(/[$,]/g, ''))
  awards.sort((a, b) => value(b) - value(a))
  const first = awards[0]
  if (awards[1] && value(first) === value(awards[1])) return
  const lead = awards.length > 1 ? 'The largest disclosed contract in these records' : 'The disclosed contract'
  return [
    { text: lead + ' was for “' + first.title + '”, valued at ' + first.amount + '.', facts: [first.id] },
    { text: 'That is the full contract value. These figures don’t establish which category accounted for the most annual spending.', facts: [first.id, amounts[0].id] }
  ]
}
