/** The total is a separate published field. A breakdown can flag a conflict
 * but cannot replace a missing value or establish which field is wrong. */
export function contractCountIssue(row: Record<string, unknown>): { warning: string; detail: string } | null {
  const { contracts, new_contracts: added, ongoing_contracts: ongoing } = row
  if (typeof added !== 'number' || typeof ongoing !== 'number' || !Number.isFinite(added) || !Number.isFinite(ongoing)) return null
  if (contracts == null) return { warning: 'Total count not stated', detail: '' }
  const sum = added + ongoing
  if (typeof contracts !== 'number' || !Number.isFinite(contracts) || contracts === sum) return null
  return {
    warning: 'Reported count differs from breakdown',
    detail: `The table reports ${contracts.toLocaleString('en-AU')} ${contracts === 1 ? 'contract' : 'contracts'}. The new and ongoing counts add up to ${sum.toLocaleString('en-AU')}.`,
  }
}

const amounts = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 12 })

/** Use the printed numbers even when the unit is suspect. Rounding the two
 * components and the total separately can leave a gap of one printed unit. */
export function contractSpending(row: Record<string, unknown>): { differs: boolean; detail: string } | null {
  const { expenditure_thousands: total, new_expenditure_thousands: added, ongoing_expenditure_thousands: ongoing } = row
  const valid = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  if (!valid(added) || !valid(ongoing)) return null
  const sum = added + ongoing
  const differs = valid(total) && valid(sum) && Math.abs(total - sum) > 1
  const { format } = amounts
  const parts = `new contracts (${format(added)}) and ongoing contracts (${format(ongoing)})`
  return {
    differs,
    detail: 'The table labels spending in thousands of dollars, including GST. ' +
      (differs ? `Amounts for ${parts} add up to ${format(sum)}. The reported total is ${format(total)}.` : `It lists amounts for ${parts}.`),
  }
}
