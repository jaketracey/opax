import type {DonorDisclosureRecord} from './donor-disclosure.js';
import type {DataTableConfig, Query, Row} from './datatable.js';
import type {AuditRow} from './audit.js';
export interface InterestRegister {source_url?: string; as_at?: string; buckets: Record<string,{items:{description:string;holder?:string|null;kind?:string;url?:string;page?:number;date?:string}[]}>}
import type {ReceiptCells} from './donor-disclosure.js';
export {receiptFigures, receiptScopeLabel, type ReceiptCells, type ReceiptFigures} from './donor-disclosure.js';
export interface PartyGraph {meta?:{source?:string;source_url?:string};nodes:(DonorDisclosureRecord & {id:string;kind:string;label:string;industry?:string;aliases?:string[]})[];edges:(ReceiptCells & {source:string;target:string;flow?:string;grant?:boolean})[]}
export function partyReturnScopeLabel(figures: ReceiptFigures): string;
export function partyReturnFigures(node: (ReceiptCells & {return_by_type?:Record<string,number>;return_by_type_year?:Record<string,Record<string,[number,number]>>}) | null | undefined): ReceiptFigures;
export function instrumentTableConfig(): DataTableConfig;
export function auditTableConfig(records: AuditRow[]): DataTableConfig;
export function interestTableData(register: InterestRegister): {rows:Row[];omitted:number};
export function interestShownNote(register: InterestRegister, shown: number, registerURL?: string | null): string;
export function interestTableConfig(rows: Row[]): DataTableConfig;
export function vicGiftsTableConfig(params?:Record<string,string>,populatedFields?:string[]): DataTableConfig;
export function vicGiftsQuery(rows:Row[],config:DataTableConfig,query?:Query): import('./datatable.js').Page;
export function stateBillsTableConfig(rows:Row[]): DataTableConfig;
export type FinanceScope = {release:string;level:string;sector:string;jurisdiction:string};
export function governmentFinanceSelection(scopes:FinanceScope[], selection:FinanceScope): Record<'level'|'sector'|'jurisdiction',{options:{value:string;label:string}[];value:string}>;
export function governmentFinanceTableConfig(rows:Row[]): DataTableConfig;
export function governmentFunctionTableConfig(rows:Row[]): DataTableConfig;
export function taxExpendituresTableConfig(rows:Row[]): DataTableConfig;
export function stateBillsTableQuery(params:URLSearchParams,config:DataTableConfig): Query;
export function partyMoneyData(graph: PartyGraph, partyId: string): {rows:Row[];scope?:string};
export function partyTableScope(scope?: string, meta?: Record<string, unknown> | null): string;
export function partyMoneyTableConfig(rows:Row[],id?:string,urlKey?:string,pageType?:string,scope?:{party:string;jurisdiction?:string}|null): DataTableConfig;
export function registerTableHTML(config:DataTableConfig,query?:Query,requestURL?:string|URL): string;
export function mountRegisterTable(el:Element,config:DataTableConfig): {destroy():void};
export function hydrateRegisterTables(root?:ParentNode): void;
export function categoryMembers(values:string[]): string[];
export function registerTableQuery(params:URLSearchParams,config:DataTableConfig):Query;

export function advertisingTitle(rows:Row[],query:unknown): string | null;
export function govAdvertisingTableConfig(rows:Row[]): DataTableConfig;
