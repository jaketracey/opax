// Place lines for state and territory members in "People in this answer".
// Before this, only a federal seat gave a line. Every name here is invented.
import type { Roster } from '../src/api/catalog-decoders';
import {
  placeForms,
  placeLine,
  rosterProfiles,
} from '../src/features/ask/people';
import {
  askEndedTerms,
  statePlaceLine,
  type EndedTerms,
} from '../src/features/ask/place-state';
import { endedParliaments } from '../src/features/your-mp/term-ended';
import { index, people } from './pinned';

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
const victorian = row('Invented Victorian', [rep('vic', 'vic_la', 'Nepean')]);
const council = row('Invented Council', [
  rep('sa', 'sa_lc', 'South Australia'),
]);
/** Every house sitting: the index was read and no term has ended. */
const sitting: EndedTerms = new Map();
/** The Victorian Assembly's term has ended for an election. */
const vicEnded = endedParliaments(
  index.electorates.map((e) =>
    e.chamber === 'vic_la' ? { ...e, dissolved_for: '2026-11-28' } : e,
  ),
);
const line = (person: Row, ended: EndedTerms | null = sitting) =>
  statePlaceLine(person, ended);

test('a state district names its chamber, so it never reads as a federal seat', () => {
  expect(line(district)).toBe('Terrigal, New South Wales Legislative Assembly');
  expect(line(row('Invented', [rep('sa', 'sa_ha', 'Morialta')]))).toBe(
    'Morialta, South Australian House of Assembly',
  );
  expect(line(row('Invented', [rep('act', 'act_la', 'Kurrajong')]))).toBe(
    'Kurrajong, ACT Legislative Assembly',
  );
  expect(line(row('Invented', [rep('qld', 'qld_la', 'Gaven')]))).toBe(
    'Gaven, Queensland Legislative Assembly',
  );
});

test('a Victorian upper house region is named as a region', () => {
  expect(line(region)).toBe(
    'Southern Metropolitan Region, Victorian Legislative Council',
  );
  expect(
    line(row('Invented', [rep('vic', 'vic_lc', 'Eastern Victoria Region')])),
  ).toBe('Eastern Victoria Region, Victorian Legislative Council');
});

test.each([
  ['nsw', 'nsw_lc', 'New South Wales', 'New South Wales Legislative Council'],
  // The roster can give a Council member a seat from another house, even a
  // federal one. A whole-state Council has no districts: none is printed.
  ['nsw', 'nsw_lc', 'Werriwa', 'New South Wales Legislative Council'],
  ['nsw', 'nsw_lc', 'Auburn', 'New South Wales Legislative Council'],
  [
    'nsw',
    'nsw_lc',
    'Legislative Council district of New South Wales',
    'New South Wales Legislative Council',
  ],
  ['sa', 'sa_lc', 'South Australia', 'South Australian Legislative Council'],
  [
    'sa',
    'sa_lc',
    'Minister for Examples',
    'South Australian Legislative Council',
  ],
  ['sa', 'sa_lc', 'Morialta', 'South Australian Legislative Council'],
  ['wa', 'wa_lc', 'South West', 'Western Australian Legislative Council'],
])(
  'a whole-state upper house names the chamber alone: %s %s "%s"',
  (jurisdiction, chamber, electorate, expected) => {
    expect(
      line(row('Invented', [rep(jurisdiction, chamber, electorate)])),
    ).toBe(expected);
  },
);

test('an office in place of a district is never printed', () => {
  expect(
    line(row('Invented', [rep('sa', 'sa_ha', 'Minister for Examples')])),
  ).toBe('South Australian House of Assembly');
});

test('a federal seat still decides the line, and an unknown chamber gives none', () => {
  const both = row('Invented Both', [
    rep('federal', 'representatives', 'Page', 'NSW'),
    rep('nsw', 'nsw_la', 'Lismore'),
  ]);
  expect(line(both)).toBeNull();
  expect(placeForms(both)?.plain).toBe('Page, New South Wales');
  expect(line(row('Invented', [rep('zz', 'zz_xx', 'Nowhere')]))).toBeNull();
  expect(line(row('Invented', []))).toBeNull();
  // `placeForms` and `placeLine` stay federal: a state row has neither.
  expect(placeForms(district)).toBeNull();
  expect(placeLine(district)).toBeNull();
});

test('no line until the ended terms are known, and none for a house whose term has ended', () => {
  for (const unknown of [null, undefined])
    for (const person of [district, region, victorian, council])
      expect(statePlaceLine(person, unknown)).toBeNull();
  expect(vicEnded.has('vic')).toBe(true);
  // The Assembly, and the Council that ends with it.
  expect(line(victorian, vicEnded)).toBeNull();
  expect(line(region, vicEnded)).toBeNull();
  // Other parliaments are untouched.
  expect(line(district, vicEnded)).toBe(
    'Terrigal, New South Wales Legislative Assembly',
  );
  expect(line(council, vicEnded)).toBe('South Australian Legislative Council');
  // Once the result is loaded the index clears and the lines return.
  expect(line(victorian, sitting)).toBe(
    'Nepean, Victorian Legislative Assembly',
  );
});

test('Ask’s people rows draw state lines only with the ended terms, and never claim service', () => {
  const roster = {
    meta: { generated: '2026-12-04' },
    people: [district, victorian, region, council],
  } as unknown as Roster;
  const slugs = { slugs: {} } as never;
  const catalogue = {
    ...people,
    people: [
      dated(district.name, [
        seat({
          name: 'Terrigal',
          jurisdiction: 'nsw',
          chamber: 'nsw_la',
          current: true,
        }),
      ]),
    ],
  } as unknown as typeof people;
  const places = (...rest: [(typeof people | null)?, (EndedTerms | null)?]) =>
    [...rosterProfiles(roster, slugs, ...rest).values()].map((p) => p.place);
  // As before: the roster alone, or the people catalogue without the index.
  expect(places()).toEqual([null, null, null, null]);
  expect(places(catalogue)).toEqual([null, null, null, null]);
  expect(places(catalogue, null)).toEqual([null, null, null, null]);
  expect(places(catalogue, sitting)).toEqual([
    'Terrigal, New South Wales Legislative Assembly',
    'Nepean, Victorian Legislative Assembly',
    'Southern Metropolitan Region, Victorian Legislative Council',
    'South Australian Legislative Council',
  ]);
  expect(places(catalogue, vicEnded)).toEqual([
    'Terrigal, New South Wales Legislative Assembly',
    null,
    null,
    'South Australian Legislative Council',
  ]);
  for (const place of places(catalogue, sitting))
    expect(place).not.toMatch(/^(?:Member|Former)/);
});

test('the ended terms come from the electorates index, and any failure is null', async () => {
  const manifest = async () => ({ data: {} }) as never;
  const rows = index.electorates.map((e) =>
    e.chamber === 'vic_la' ? { ...e, dissolved_for: '2026-11-28' } : e,
  );
  const read = await askEndedTerms({
    manifest,
    electorates: async () =>
      ({ data: { ...index, electorates: rows } }) as never,
  });
  expect(read?.has('vic')).toBe(true);
  expect(await askEndedTerms({ manifest })).toBeNull();
  expect(
    await askEndedTerms({
      manifest,
      electorates: async () => {
        throw new Error('offline');
      },
    }),
  ).toBeNull();
});
