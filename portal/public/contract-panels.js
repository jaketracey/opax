// AusTender names a group in both notices. The ABN used to group a profile
// cannot allocate the estimate to one airline. Match these reviewed notices
// exactly, including in projections that carry only a profile ID or a CN.
const name = 'Air Travel Panel Providers';
const panels = [
  ['CN4288213', 's-b219325e4d97e627825f', 3000000000],
  ['CN3362717', 's-6d7510bf1e608a3f0867', 4459948872],
].map(([id, profile, amount]) => ({
  id, profile, amount, name,
  label: `${name} · ${id} panel estimate`,
  basis: `${id} panel estimate for ${name}. The notice gives no amount for an individual airline.`,
}));

export function panelNotice(row) {
  return panels.find(p => row.id === p.id && row.amount === p.amount
    && (row.agency === 'Commonwealth of Australia' || (row.agency == null && row.supplier_id === p.profile))
    && (row.supplier_id == null || row.supplier_id === p.profile)
    && (row.reported_supplier == null || row.reported_supplier === p.name));
}

export function panelProfile(row) {
  // The ranked agency preview has ID and total only. Never relabel an
  // aggregate that also includes other notices.
  return panels.find(p => row.id === p.profile && row.total === p.amount
    && (row.count == null || row.count === 1)
    && (!row.contracts || (row.contracts.length === 1 && panelNotice(row.contracts[0]) === p)));
}
