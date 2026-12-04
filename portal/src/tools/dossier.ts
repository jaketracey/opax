/** Ask's cross-source brief: one call reads every register that holds a named person, government body or organisation. */
import { personBrief } from './person-brief'
import { agencyBrief } from './agency-brief'
import { orgBrief } from './org-brief'
import { clip } from './record-common'
import type { ToolDefinition } from './types'

export const tool: ToolDefinition = {
  name: 'dossier',
  description: 'One call for an overview, profile, rundown, "what do we know about" or connections question about a named person (MP, senator, minister), a government body (agency, department, government company) or an organisation (company, donor, supplier, lobby client). Reads every matching OPAX register at once and returns a few records from each, grouped by source with OPAX and source links: for a person their pay, expenses, interests, votes, bills, speeches, and money recorded for their party and seat; for a body its annual report figures, head\'s pay, contracts, grants, integrity reports and hearings; for an organisation its contracts, grants, receipts to parties, lobbying and meetings. Start here for these questions, write the answer across the sources it returns, and call the tool named in more for depth. Present records side by side as records.',
  inputSchema: { type: 'object', additionalProperties: false, properties: {
    subject: { type: 'string', minLength: 2, maxLength: 160, description: 'The name as asked, e.g. "Penny Wong", "CSIRO", "Thales Australia".' },
    kind: { type: 'string', enum: ['person', 'body', 'organisation'] },
  }, required: ['subject', 'kind'], examples: [{ subject: 'Penny Wong', kind: 'person' }, { subject: 'CSIRO', kind: 'body' }, { subject: 'Thales Australia', kind: 'organisation' }] },
  stepLabel: args => ({ label: 'Gathering records across registers', arg: clip(args.subject, 40) }),
  handler: (env, args) => args.kind === 'person' ? personBrief(env, String(args.subject)) : args.kind === 'body' ? agencyBrief(env, String(args.subject)) : orgBrief(env, String(args.subject)),
}
