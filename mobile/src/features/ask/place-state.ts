import type { Roster } from '../../api/catalog-decoders';
import type { Catalogs } from '../../api/catalogs';
import { chamberName, jurisdictionName } from '../../design/parliament';
import {
  endedParliaments,
  termEndedFor,
  type EndedTerms,
} from '../your-mp/term-ended';

export type { EndedTerms };

type RosterPerson = Roster['people'][number];
type Seat = NonNullable<RosterPerson['representation']>[number];

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
// A roster "electorate" that is an office or the chamber itself, not a place.
const notAPlace =
  /\b(?:minister|premier|treasurer|leader|speaker|president|whip|secretary|attorney|council|assembly|parliament|member)\b/i;

/** The state or territory seat the roster records last, with none federal. */
export function stateSeat(person: RosterPerson): Seat | null {
  const seats = person.representation ?? [];
  if (seats.some((seat) => seat.jurisdiction === 'federal')) return null;
  return seats.at(-1) ?? null;
}

/**
 * Upper houses with districts of their own: Victoria's regions and
 * Tasmania's divisions. Every other Council is elected by the whole state,
 * and the roster's "electorate" for its members is not a seat there (it can
 * be a seat the person once held in another house), so it is never printed.
 */
const hasDistricts = (chamber: string) =>
  !/_lc$/i.test(chamber) || /^(?:vic|tas)_lc$/i.test(chamber);

/**
 * The parliaments whose term has ended, from the electorates index (the
 * read Search and Your MP already make). Null when it cannot be read: Ask
 * then draws no state place line, as before there were any.
 */
export async function askEndedTerms(
  source: Pick<Catalogs, 'manifest'> & Partial<Pick<Catalogs, 'electorates'>>,
): Promise<EndedTerms | null> {
  try {
    if (!source.electorates) return null;
    const manifest = await source.manifest();
    const index = await source.electorates(manifest.data);
    return endedParliaments(index.data.electorates);
  } catch {
    return null;
  }
}

/**
 * A state or territory member's place line, for someone the roster records
 * in no federal seat. The chamber is named with its parliament, so a state
 * district never reads as a federal electorate:
 * - a district: "Terrigal, New South Wales Legislative Assembly";
 * - a Victorian upper house region: "Southern Metropolitan Region,
 *   Victorian Legislative Council";
 * - an upper house elected by the whole state: "South Australian
 *   Legislative Council".
 *
 * It names the seat and claims nothing about service: no "Member for" and
 * no "Former member for"; the roster's `current` flag is set for few state
 * members. Even so a seat named beside a person reads as theirs now, so the
 * line is drawn only once `ended` is known, and never for a house whose
 * term has ended for an election (the Council too, where it ends with the
 * Assembly): those rows have no line, as before. Null also where the
 * chamber is one this release cannot name.
 */
export function statePlaceLine(
  person: RosterPerson,
  ended: EndedTerms | null | undefined,
): string | null {
  const seat = stateSeat(person);
  if (!seat || !ended) return null;
  if (
    termEndedFor(
      { jurisdiction: seat.jurisdiction, chamber: seat.chamber },
      ended,
    )
  )
    return null;
  const chamber = chamberName(seat.chamber, seat.jurisdiction);
  if (!chamber || /^(?:House of Representatives|Senate)/.test(chamber))
    return null;
  const named = seat.electorate.trim();
  if (
    !hasDistricts(seat.chamber) ||
    !named ||
    notAPlace.test(named) ||
    [seat.state, seat.jurisdiction, jurisdictionName(seat.jurisdiction)].some(
      (state) => !!state && same(state, named),
    )
  )
    return chamber;
  const region = /^vic_lc$/i.test(seat.chamber) && !/\bregion$/i.test(named);
  return `${named}${region ? ' Region' : ''}, ${chamber}`;
}
