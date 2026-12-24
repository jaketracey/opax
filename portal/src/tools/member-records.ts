/** Shared roster resolution for public member-record tools. No surname guessing. */
import { resolveRosterName } from './reference-people'
import { object, records } from './published-records'
import { readToolAsset, type ToolEnv } from './types'

export interface MemberRecord extends Record<string, unknown> { name: string; pid?: string; full?: string; speeches?: number }
export async function resolveMember(env: ToolEnv, name: string) {
  const raw = object(await readToolAsset(env, '/parliamentarians.json'))
  if (!Array.isArray(raw.people)) throw new Error('Member roster unavailable')
  const people = records(raw.people).filter((p): p is MemberRecord => typeof p.name === 'string')
  const resolution = await resolveRosterName<MemberRecord>({ asset: path => readToolAsset(env, path), signal: env.signal }, name, people)
  return { people, resolution, person: resolution.status === 'matched' ? resolution.candidates[0].person as MemberRecord : undefined }
}
export const memberResolutionNotes = ['No unambiguous member matches the published roster. Use a full roster name; an unknown member does not establish a zero count.']
