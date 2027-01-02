type Panel = { id: string; profile: string; amount: number; name: string; label: string; basis: string };
export function panelNotice(row: { id?: unknown; amount?: unknown; supplier_id?: unknown; agency?: unknown; reported_supplier?: unknown }): Panel | undefined;
export function panelProfile(row: { id?: unknown; total?: unknown; count?: unknown; contracts?: unknown }): Panel | undefined;
