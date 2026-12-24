type RosterPerson = {current?: boolean; states?: string[]; chambers?: string[]; representation?: unknown[]; affiliations?: unknown[]} | null | undefined
export type ProfileHouse = {chamber: string; jurisdiction: string; house: string; label: string; status: '' | 'current' | 'former' | 'unknown'}
export function profileJurisdictions(person: RosterPerson): {jurisdictions: {id: string; label: string}[]; chambers: string[]; representations: any[]; earlier: any[]}
export function earlierSeats(person: RosterPerson): string[]
export function profileHouses(person: RosterPerson, seatsNow?: {chamber?: string; jurisdiction?: string}[]): {rows: ProfileHouse[]; parliamentsOnly: string[]}
export function profileAffiliations(person: RosterPerson): any[]
export type ProfileLead = {title?: string; description?: string; href: string; label: string};
export function profileLead(person: RosterPerson & {name: string; pid?: string; speeches?: number | null; speech_scope?: unknown; roster_only?: boolean; speech_count_basis?: string}): ProfileLead | null;
export function profileLeadHTML(lead: ProfileLead | null, esc: (text: string) => string): string;
