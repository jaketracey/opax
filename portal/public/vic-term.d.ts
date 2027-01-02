export interface VicTermRow { jurisdiction?: string; chamber: string; name: string; dissolved_for?: string | null; representatives?: {party?: string; person_id?: string; person: {name: string; aliases?: string[]; legacy_person_id?: string}}[] }
export const VIC_VACANT_AT_EXPIRY: {chamber: string; electorate: string}[];
export function vicSeatEnded(row: VicTermRow | null | undefined, rows: VicTermRow[] | null | undefined): boolean;
export function vicSeatVacantAtExpiry(row: VicTermRow | null | undefined): boolean;
export function vicMembersAtExpiry<T extends VicTermRow>(row: T, rows: VicTermRow[] | null | undefined): NonNullable<T['representatives']>;
export function vicExpiredPhrase(row?: {chamber?: string} | null, withYear?: boolean): string;
export function vicMemberRole(row: {name: string; chamber: string}): string;
export function vicVacantSentence(row?: {chamber?: string} | null, withYear?: boolean): string;
export function vicTermEnd<T extends VicTermRow>(person: {name: string; pid?: string | null; representation?: {electorate: string; jurisdiction: string; chamber: string}[] | null} | null | undefined, rows: T[] | null | undefined): {row: T | null} | null;
export function vicSeated(rows: VicTermRow[] | null | undefined): boolean;
export function vicLeft(person: {name: string; pid?: string | null; representation?: {electorate: string; jurisdiction: string; chamber: string}[] | null} | null | undefined, rows: VicTermRow[] | null | undefined): boolean;
export function vicFormerRole(person: {name: string; pid?: string | null; current?: boolean; speech_scope?: unknown; representation?: {electorate: string; jurisdiction: string; chamber: string; end?: string | null}[] | null} | null | undefined, rows: VicTermRow[] | null | undefined): {word: string; seat: string; row: VicTermRow | null} | null;
export function vicTermEndDay(): {long: string; short: string};
export function vicIsMember(rep: NonNullable<VicTermRow['representatives']>[number], person: {name: string; pid?: string | null}): boolean;

export interface VicDeclaration {
  chamber: 'vic_la' | 'vic_lc'; url: string; fetched: string; members: {name: string; party: string}[];
  votes?: number; against_votes?: number; share?: number; against?: string; against_share?: number; margin?: number;
}
export const VIC_RESULTS: string;
export const VIC_DECLARATIONS: string;
export function declarationFor(seat: {jurisdiction:string; chamber:string; name:string; status:string}, data: unknown, now?: number): VicDeclaration | null;
export function declarationText(row: VicDeclaration): string;
export function electorateTitle(name: string, row: VicDeclaration | null): string;
export function declarationBody(row: VicDeclaration, esc: (text: string) => string): string;
