export const CHAMBERS: Record<string, string>;
export function rosterCountNote(status: unknown, asOf: unknown, count: number, capacity: unknown): string;
export interface ElectoratePersonSeat { name: string; url: string; chamber: string; jurisdiction?: string; current?: boolean; as_of?: string }
export interface MemberRosterSource { source_id: string; label: string; url: string; fetched_at: string }
export interface SeatMember { electorates?: readonly ElectoratePersonSeat[]; person_id?: string; legacy_person_id?: string; sources?: readonly string[]; source_url?: string }
export function memberRosterSources(profile: { states: readonly string[]; chambers?: readonly string[]; pid?: string }, member?: SeatMember | null, sources?: readonly MemberRosterSource[]): {label: string; href: string}[];
export function findPerson<T extends { name: string; aliases?: string[] }>(people: readonly T[], name: string): T | null;
export function memberSeats(person: { electorates?: readonly ElectoratePersonSeat[] } | null | undefined): { name: string; href: string; chamber: string }[];
