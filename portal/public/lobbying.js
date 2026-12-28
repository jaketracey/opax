// The old export folds several registers into one row. Queensland published
// independent client lists and logs of contacts, with no firm on a list row.
// Never interpret the earliest date on a mixed row as a registration date.
export function lobbyingEntry(row, filter) {
  const places = String(row.jurisdiction || '').split(',').map(s => s.trim()).filter(Boolean);
  const scoped = places.filter(j => !filter || j.toLowerCase() === filter.toLowerCase());
  const evidence = (row.evidence || []).filter(e => scoped.includes(e.jurisdiction));
  const registers = scoped.filter(j => j !== 'QLD');
  const clientOnly = row.firm === '(unlinked: QLD client list)' || evidence.some(e => e.basis === 'client_list');
  const contact = !clientOnly && scoped.includes('QLD');
  const type = clientOnly ? 'client_list' : !contact ? 'register' : registers.length ? 'mixed' : 'contact_log';
  const earliest = values => values.filter(Boolean).sort()[0] || null;
  const firstContact = contact ? earliest(evidence.map(e => e.first_contact)) ||
    (places.length === 1 ? row.registered : null) : null;
  const terms = evidence.filter(e => e.basis === 'register');
  const scopedDate = earliest(terms.map(e => e.registered));
  const merged = places.includes('QLD') || scoped.length !== places.length;
  const listed = registers.length ? scopedDate || (!merged && !evidence.length ? row.registered : null) : null;
  // A missing cease date alone does not establish current registration.
  const status = terms.some(e => e.status === 'current') ? 'current'
    : terms.length ? (terms.every(e => e.status === 'ceased') ? 'ceased' : 'unknown')
    : registers.length && row.ceased ? 'ceased' : 'unknown';
  return { type, firm: clientOnly ? null : row.firm, registers, listed, firstContact, status };
}

export function lobbyingText(entry, date) {
  if (entry.type === 'client_list') return 'Queensland client list · No firm named';
  const parts = [];
  if (entry.registers.length) {
    const title = entry.registers.join(', ') + (entry.registers.length === 1 ? ' client register' : ' client registers');
    parts.push(title + (entry.listed ? ' · First listed ' + date(entry.listed) : '') + (entry.status === 'ceased' ? ' · Ceased' : ''));
  }
  if (entry.type === 'mixed' || entry.type === 'contact_log') {
    parts.push('Queensland contact log' + (entry.firstContact ? ' · First logged contact ' + date(entry.firstContact) : ''));
  }
  return parts.join('. ');
}
