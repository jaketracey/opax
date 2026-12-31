import type {DataTableConfig, Page} from './datatable.js';
export const GRANTS_COVERAGE: string;
export const GRANTS_SEARCH_KEYS: string[];
export function federalAwardId(value: unknown): string | null;
export function grantsTableConfig(params?: URLSearchParams): DataTableConfig;
export function grantsTableHTML(page: Page, params?: URLSearchParams, requestURL?: URL, historical?: boolean): string;
export function mountGrantsTable(el: Element, params?: URLSearchParams, options?: {signal?: AbortSignal}): Promise<{destroy(): void}>;
