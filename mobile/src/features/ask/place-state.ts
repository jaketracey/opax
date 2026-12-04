import type { Roster } from '../../api/catalog-decoders';
import { chamberName, jurisdictionName } from '../../design/parliament';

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
 * no "Former member for". Ask holds no record of which state houses are
 * sitting (a term can have ended for an election), and the roster's
 * `current` flag is set for few state members. Null where the chamber is
 * one this release cannot name.
 */
export function statePlaceLine(person: RosterPerson): string | null {
  const seat = stateSeat(person);
  if (!seat) return null;
  const chamber = chamberName(seat.chamber, seat.jurisdiction);
  if (!chamber || /^(?:House of Representatives|Senate)/.test(chamber))
    return null;
  const named = seat.electorate.trim();
  // A whole-state upper house records the state as its "electorate".
  if (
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

/** The one line in the three places `placeForms` gives: every form is it. */
export function statePlaceForms(person: RosterPerson) {
  const plain = statePlaceLine(person);
  return plain ? { current: plain, former: plain, plain } : null;
}
