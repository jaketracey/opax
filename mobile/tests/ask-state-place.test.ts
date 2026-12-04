// Place lines for state and territory members in "People in this answer".
// Before this, only a federal seat gave a line. Every name here is invented.
import type { Roster } from '../src/api/catalog-decoders';
import {
  placeForms,
  placeLine,
  rosterProfiles,
} from '../src/features/ask/people';
import {
  statePlaceForms,
  stateServiceStatus,
} from '../src/features/ask/place-state';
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
const assembly = row('Invented Assembly', [rep('sa', 'sa_ha', 'Morialta')]);
const territory = row('Invented Territory', [
  rep('act', 'act_la', 'Kurrajong'),
]);

test('a state district names its chamber, so it never reads as a federal seat', () => {
  expect(statePlaceForms(district)).toEqual({
    plain: 'Terrigal, New South Wales Legislative Assembly',
    current: 'Member for Terrigal, New South Wales Legislative Assembly',
    former: 'Former member for Terrigal, New South Wales Legislative Assembly',
  });
  expect(placeForms(assembly)?.plain).toBe(
    'Morialta, South Australian House of Assembly',
  );
  expect(placeForms(territory)?.plain).toBe(
    'Kurrajong, ACT Legislative Assembly',
  );
});

test('a Victorian upper house region is named as a region', () => {
  expect(placeForms(region)).toEqual({
    plain: 'Southern Metropolitan Region, Victorian Legislative Council',
    current:
      'Member for Southern Metropolitan Region, Victorian Legislative Council',
    former:
      'Former member for Southern Metropolitan Region, Victorian Legislative Council',
  });
  expect(
    placeForms(
      row('Invented', [rep('vic', 'vic_lc', 'Eastern Victoria Region')]),
    )?.plain,
  ).toBe('Eastern Victoria Region, Victorian Legislative Council');
});

test('an upper house elected by the whole state names the chamber alone', () => {
  expect(placeForms(council)).toEqual({
    plain: 'South Australian Legislative Council',
    current: 'Member of the South Australian Legislative Council',
    former: 'Former member of the South Australian Legislative Council',
  });
  expect(
    placeForms(row('Invented', [rep('nsw', 'nsw_lc', 'New South Wales')]))
      ?.plain,
  ).toBe('New South Wales Legislative Council');
});

test('a federal seat still decides the line, and an unknown chamber gives none', () => {
  const both = row('Invented Both', [
    rep('federal', 'representatives', 'Page', 'NSW'),
    rep('nsw', 'nsw_la', 'Lismore'),
  ]);
  expect(statePlaceForms(both)).toBeNull();
  expect(placeForms(both)?.plain).toBe('Page, New South Wales');
  expect(
    placeForms(row('Invented', [rep('zz', 'zz_xx', 'Nowhere')])),
  ).toBeNull();
  expect(placeForms(row('Invented', []))).toBeNull();
});

test('from the roster alone the seat is named without a claim, unless the roster says former', () => {
  expect(placeLine(district)).toBe(
    'Terrigal, New South Wales Legislative Assembly',
  );
  // `current: true` is set for few state members and names no seat.
  expect(placeLine({ ...district, current: true } as Row)).toBe(
    'Terrigal, New South Wales Legislative Assembly',
  );
  expect(placeLine({ ...district, current: false } as Row)).toBe(
    'Former member for Terrigal, New South Wales Legislative Assembly',
  );
});

test('"Member for" needs a dated seat of the same name held now in that parliament', () => {
  const held = seat({
    name: 'Terrigal',
    jurisdiction: 'nsw',
    chamber: 'nsw_la',
    current: true,
  });
  expect(stateServiceStatus(district, dated(district.name, [held]))).toBe(
    'current',
  );
  expect(
    stateServiceStatus(
      district,
      dated(district.name, [{ ...held, current: false }]),
    ),
  ).toBe('former');
  // Sitting now for another district, or in another parliament: no claim.
  expect(
    stateServiceStatus(
      district,
      dated(district.name, [{ ...held, name: 'Gosford' }]),
    ),
  ).toBe('unknown');
  expect(
    stateServiceStatus(
      district,
      dated(district.name, [
        seat({
          name: 'Robertson',
          jurisdiction: 'federal',
          chamber: 'representatives',
          current: true,
        }),
      ]),
    ),
  ).toBe('unknown');
  expect(stateServiceStatus(district)).toBe('unknown');
  // The dated release names the region in full.
  expect(
    stateServiceStatus(
      region,
      dated(region.name, [
        seat({
          name: 'Southern Metropolitan Region',
          jurisdiction: 'vic',
          chamber: 'vic_lc',
          current: true,
        }),
      ]),
    ),
  ).toBe('current');
});

test('Ask’s people rows give state members a line of the same height in every form', () => {
  const roster = {
    meta: { generated: '2026-12-04' },
    people: [district, region, council],
  } as unknown as Roster;
  const slugs = {
    slugs: Object.fromEntries(
      roster.people.map((p) => [
        p.name,
        p.name.toLowerCase().replace(/\s+/g, '-'),
      ]),
    ),
  } as never;
  const first = rosterProfiles(roster, slugs);
  if (!first.size) throw new Error('The slug fixture did not match.');
  expect(first.get(district.name)).toMatchObject({
    place: 'Terrigal, New South Wales Legislative Assembly',
    placeForms: [
      'Terrigal, New South Wales Legislative Assembly',
      'Member for Terrigal, New South Wales Legislative Assembly',
      'Former member for Terrigal, New South Wales Legislative Assembly',
    ],
  });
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
      dated(council.name, [
        seat({
          name: 'South Australia',
          jurisdiction: 'sa',
          chamber: 'sa_lc',
          current: false,
        }),
      ]),
    ],
  } as unknown as typeof people;
  const sharpened = rosterProfiles(roster, slugs, catalogue);
  expect(sharpened.get(district.name)?.place).toBe(
    'Member for Terrigal, New South Wales Legislative Assembly',
  );
  expect(sharpened.get(council.name)?.place).toBe(
    'Former member of the South Australian Legislative Council',
  );
  expect(sharpened.get(region.name)?.place).toBe(
    'Southern Metropolitan Region, Victorian Legislative Council',
  );
  // The line shown is always one of the forms laid out.
  for (const person of sharpened.values())
    expect(person.placeForms).toContain(person.place);
});
