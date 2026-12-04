/** Ask's cross-source brief: one call reads every register that holds a named person, government body or organisation. */
import { personBrief } from './person-brief'
import { agencyBrief } from './agency-brief'
import { orgBrief } from './org-brief'
import { clip } from './record-common'
import type { ToolDefinition } from './types'

export const tool: ToolDefinition = {
  name: 'dossier', askOnly: true,
  // Kept short on purpose: every Ask tool's specification is reserved against each turn's share of the per-question
  // spend cap (docs/DATA-AGENCY-REPORTS.md), so one tool with three kinds stands in for three tools.
  description: 'Start here for an overview, profile, rundown, "what do we know about" or connections question about a named person (MP, senator, minister), body (agency, department, government company) or organisation (company, donor, supplier). Reads every OPAX register holding the name at once and returns a few records per source with links. Enough for an overview: answer across every source, side by side as records; call a source\'s more tool only for extra depth.',
  inputSchema: { type: 'object', additionalProperties: false, properties: {
    subject: { type: 'string', minLength: 2, maxLength: 160 },
    kind: { type: 'string', enum: ['person', 'body', 'organisation'] },
  }, required: ['subject', 'kind'], examples: [{ subject: 'CSIRO', kind: 'body' }] },
  stepLabel: args => ({ label: 'Gathering records across registers', arg: clip(args.subject, 40) }),
  // person: pay, expenses, interests, votes, bills, speeches, hearings, and money recorded for their party and seat.
  // body: annual report figures, head's pay, contracts, grants, integrity reports, advertising, meetings and hearings.
  // organisation: contracts, grants, receipts disclosed by parties, lobbying, meetings, declared interests and hearings.
  handler: (env, args) => args.kind === 'person' ? personBrief(env, String(args.subject)) : args.kind === 'body' ? agencyBrief(env, String(args.subject)) : orgBrief(env, String(args.subject)),
}
