// Place lines for state and territory members in "People in this answer".
// Before this, only a federal seat gave a line. Every name here is invented.
import type { Roster } from '../src/api/catalog-decoders';
import {
  placeForms,
  placeLine,
  rosterProfiles,
} from '../src/features/ask/people';
import { statePlaceLine } from '../src/features/ask/place-state';
import { people } from './pinned';

type Row = Roster['people'][number];
type Rep = NonNullable<Row['representation']>[number];
const template = people.people.find((p) => p.electorates.length)!;
type Seat = (typeof template.electorates)[number];
const seat = (over: Partial<Seat>): Seat => ({
  ...template.electorates[0]!,
  ...over,
});
const rep = (
  jurisdiction: string,
  chamber: string,
  electorate: string,
  state: string | null = jurisdiction.toUpperCase(),
): Rep => ({ jurisdiction, chamber, electorate, state }) as Rep;
const row = (
  name: string,
  representation: Rep[],
  over: Partial<Row> = {},
): Row =>
  ({
    name,
    pid: `pid-${name}`,
    party: 'Invented Party',
    speeches: 1,
    states: [...new Set(representation.map((r) => r.jurisdiction))],
    chambers: representation.map((r) => r.chamber),
    representation,
    ...over,
  }) as unknown as Row;
const dated = (name: string, seats: Seat[]) =>
  ({
    ...template,
    person_id: `person_${name.replace(/\W/g, '')}`,
    name,
    aliases: [],
    legacy_person_id: `pid-${name}`,
    electorates: seats,
  }) as unknown as typeof template;

const district = row('Invented District', [rep('nsw', 'nsw_la', 'Terrigal')]);
const region = row('Invented Region', [
  rep('vic', 'vic_lc', 'Southern Metropolitan'),
]);
const council = row('Invented Council', [
  rep('sa', 'sa_lc', 'South Australia'),
]);

test('a state district names its chamber, so it never reads as a federal seat', () => {
  expect(statePlaceLine(district)).toBe(
    'Terrigal, New South Wales Legislative Assembly',
  );
  expect(placeLine(row('Invented', [rep('sa', 'sa_ha', 'Morialta')]))).toBe(
    'Morialta, South Australian House of Assembly',
  );
  expect(placeLine(row('Invented', [rep('act', 'act_la', 'Kurrajong')]))).toBe(
    'Kurrajong, ACT Legislative Assembly',
  );
  expect(placeLine(row('Invented', [rep('qld', 'qld_la', 'Gaven')]))).toBe(
    'Gaven, Queensland Legislative Assembly',
  );
});

test('a Victorian upper house region is named as a region', () => {
  expect(placeLine(region)).toBe(
    'Southern Metropolitan Region, Victorian Legislative Council',
  );
  expect(
    placeLine(
      row('Invented', [rep('vic', 'vic_lc', 'Eastern Victoria Region')]),
    ),
  ).toBe('Eastern Victoria Region, Victorian Legislative Council');
});

test('an upper house elected by the whole state names the chamber alone', () => {
  expect(placeLine(council)).toBe('South Australian Legislative Council');
  expect(
    placeLine(row('Invented', [rep('nsw', 'nsw_lc', 'New South Wales')])),
  ).toBe('New South Wales Legislative Council');
  // Roster values that are the chamber or an office, not a place.
  expect(
    placeLine(
      row('Invented', [
        rep('nsw', 'nsw_lc', 'Legislative Council district of New South Wales'),
      ]),
    ),
  ).toBe('New South Wales Legislative Council');
  expect(
    placeLine(row('Invented', [rep('sa', 'sa_lc', 'Minister for Examples')])),
  ).toBe('South Australian Legislative Council');
});

test('a federal seat still decides the line, and an unknown chamber gives none', () => {
  const both = row('Invented Both', [
    rep('federal', 'representatives', 'Page', 'NSW'),
    rep('nsw', 'nsw_la', 'Lismore'),
  ]);
  expect(statePlaceLine(both)).toBeNull();
  expect(placeForms(both)?.plain).toBe('Page, New South Wales');
  expect(
    placeForms(row('Invented', [rep('zz', 'zz_xx', 'Nowhere')])),
  ).toBeNull();
  expect(placeForms(row('Invented', []))).toBeNull();
});

test('the line names the seat and never claims service, whatever the record says', () => {
  const line = 'Terrigal, New South Wales Legislative Assembly';
  for (const current of [undefined, true, false])
    for (const status of [undefined, 'current', 'former', 'unknown'] as const)
      expect(placeLine({ ...district, current } as Row, status)).toBe(line);
  const held = seat({
    name: 'Terrigal',
    jurisdiction: 'nsw',
    chamber: 'nsw_la',
    current: true,
  });
  const roster = {
    meta: { generated: '2026-12-04' },
    people: [district, region, council],
  } as unknown as Roster;
  const slugs = { slugs: {} } as never;
  const catalogue = {
    ...people,
    people: [
      dated(district.name, [held]),
      dated(council.name, [
        {
          ...held,
          name: 'South Australia',
          jurisdiction: 'sa',
          chamber: 'sa_lc',
          current: false,
        },
      ]),
    ],
  } as unknown as typeof people;
  for (const profiles of [
    rosterProfiles(roster, slugs),
    rosterProfiles(roster, slugs, catalogue),
  ]) {
    expect([...profiles.values()].map((p) => p.place)).toEqual([
      line,
      'Southern Metropolitan Region, Victorian Legislative Council',
      'South Australian Legislative Council',
    ]);
    // One form to lay out, so the row is one line tall from the first frame.
    for (const person of profiles.values())
      expect(person.placeForms).toEqual([person.place]);
  }
});
