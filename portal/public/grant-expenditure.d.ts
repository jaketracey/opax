export function qldExpenditureId(value: unknown): string | null;
export const qldSource: string;
export function expenditureRecipient(record: Record<string, unknown> | null): boolean;
export function selectedExpenditure<T extends {id: string; v?: number}>(jurisdiction: string, params: URLSearchParams, recipient: {id: string; grants?: T[]}): T | undefined;
export function agreementStart(row: {s?: string; fy?: string}): string;
