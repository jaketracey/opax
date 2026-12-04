import type { PeopleCatalog, Roster } from '../../api/catalog-decoders';
import {
  federalServiceStatus,
  type PartyStatus,
} from '../../api/party-transforms';
import { chamberName, jurisdictionName } from '../../design/parliament';

type RosterPerson = Roster['people'][number];
type DatedPerson = PeopleCatalog['people'][number];
type Seat = NonNullable<RosterPerson['representation']>[number];
export type PlaceForms = { current: string; former: string; plain: string };

const federal = (seat: Seat) => seat.jurisdiction === 'federal';
const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** The state or territory seat the roster records last, with none federal. */
export function stateSeat(person: RosterPerson): Seat | null {
  const seats = person.representation ?? [];
  if (seats.some(federal)) return null;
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
 * Null where the chamber is one this release cannot name.
 */
export function statePlaceForms(person: RosterPerson): PlaceForms | null {
  const seat = stateSeat(person);
  if (!seat) return null;
  const chamber = chamberName(seat.chamber, seat.jurisdiction);
  if (!chamber || /^(?:House of Representatives|Senate)/.test(chamber))
    return null;
  const named = seat.electorate.trim();
  // A whole-state upper house records the state as its "electorate".
  const whole =
    !named ||
    [seat.state, seat.jurisdiction, jurisdictionName(seat.jurisdiction)].some(
      (state) => !!state && same(state, named),
    );
  if (whole)
    return {
      current: `Member of the ${chamber}`,
      former: `Former member of the ${chamber}`,
      plain: chamber,
    };
  const region = /^vic_lc$/i.test(seat.chamber) && !/\bregion$/i.test(named);
  const where = `${named}${region ? ' Region' : ''}, ${chamber}`;
  return {
    current: `Member for ${where}`,
    former: `Former member for ${where}`,
    plain: where,
  };
}

/**
 * Whether the record says the person holds that state seat now. "Member
 * for" is claimed only on a dated seat held now in the same parliament and
 * of the same name; dated seats there that have all ended say former, as
 * does the roster's own `current: false`. Anything else names the seat
 * alone. The roster's `current: true` is not enough: it is set for few
 * state members and does not say which seat.
 */
export function stateServiceStatus(
  person: RosterPerson,
  dated?: DatedPerson,
): PartyStatus {
  const seat = stateSeat(person);
  if (!seat) return 'unknown';
  const seats = (dated?.electorates ?? []).filter(
    (held) => held.jurisdiction === seat.jurisdiction,
  );
  const now = seats.filter((held) => held.current);
  if (now.length)
    return now.some(
      (held) =>
        same(held.chamber, seat.chamber) &&
        (same(held.name, seat.electorate) ||
          same(held.name.replace(/\s+region$/i, ''), seat.electorate)),
    )
      ? 'current'
      : 'unknown';
  if (seats.length || person.current === false) return 'former';
  return 'unknown';
}

/** The status behind a person's place line: federal first, else their state seat. */
export function placeStatus(
  person: RosterPerson,
  dated?: DatedPerson,
  people?: PeopleCatalog | null,
): PartyStatus {
  return stateSeat(person)
    ? stateServiceStatus(person, dated)
    : federalServiceStatus(person, dated, people);
}
