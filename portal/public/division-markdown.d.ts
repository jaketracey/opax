export function billNoteRepair(text: unknown): string;
export function billStripTitle(text: unknown, bill?: {title?: string; short_title?: string}): string;
export function billStripStage(text: unknown, stage?: string): string;
export function divisionPlain(text: unknown): string;
export function renderDivisionMarkdown(text: unknown): string;
export function divisionLimitHTML(division: { question?: string; source_url?: string; url?: string }): string;
export interface DivisionCoverage {
  duplicate_of?: string | null;
  member_coverage?: string;
  refresh_retained?: boolean;
  refresh_retained_reason?: string | null;
}
export function divisionReading(division: {
  key?: string; house?: string | null; jurisdiction?: string; date?: string;
  question?: string | null; name?: string; source_url?: string; url?: string;
  _meta?: DivisionCoverage;
}, title: string): { reference: string; summary: boolean; heading: string; html: string };
