import type { Column, DataTableConfig, Page, Query } from './datatable.js';
export function stateContractDateBasis(id: unknown): string;
export function stateContractHref(id: string): string;
export const STATE_CONTRACTS_PATH: string;
export const STATE_CONTRACTS_ENDPOINT: string;
export const stateContractColumns: Column[];
export function stateContractsTableConfig(jurisdictions?: string[]): DataTableConfig;
export function stateContractLinks(codes: string[], query: Query, page: Page): {
  code: string; href: string; count: string; current: boolean; hidden: boolean;
}[];
export function contractResultsHref(referrer: string, origin: string): string | null;
export function mountStateContracts(host: Element): {destroy(): void};
