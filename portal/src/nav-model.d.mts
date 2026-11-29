export interface NavCrumb { label: string; href?: string }
export function trail(address: string, ...records: Array<string | NavCrumb>): NavCrumb[];
export function pageTrail(address: string, record?: string, options?: { donorNamed?: boolean }): NavCrumb[];
export function navGates(env: { REPORTS_ENABLED?: string }): string;
