type LobbyingEntry = {
  type: 'client_list' | 'register' | 'contact_log' | 'mixed'
  firm: string | null
  registers: string[]
  listed: string | null
  firstContact: string | null
  status: 'current' | 'ceased' | 'unknown'
}
export function lobbyingEntry(row: Record<string, unknown>, filter?: string): LobbyingEntry
export function lobbyingText(entry: LobbyingEntry, date: (day: string) => string): string
export function lobbyingSources(entries: LobbyingEntry[]): { label: string; href: string }[]
