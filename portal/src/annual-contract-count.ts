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
