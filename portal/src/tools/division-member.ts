/** A federal roster pid and a division's tvfy_ ID refer to the same person.
 * Different printed names need a unique roster owner. A conflicting ID rules
 * out even an exact name. State rolls have their own ID namespaces. */
export function federalVoteMatcher(people: { pid?: unknown }[], pid: unknown) {
  const id = typeof pid === 'string' && /^\d+$/.test(pid) ? pid : null
  const unique = id !== null && people.filter(p => p.pid === id).length === 1
  return (sourceId: unknown, sameName: boolean) => {
    if (!id || !sourceId) return sameName
    return String(sourceId).replace(/^tvfy_/, '') === id && (sameName || unique)
  }
}
