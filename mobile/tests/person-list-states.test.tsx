import { Text as NativeText } from 'react-native';
import { act } from 'react';
import { SegmentedPicker } from '../src/design/controls';
import { RouteOptions } from '../src/navigation/preview';
import { MemberVoteRow } from '../src/features/people/MemberVoteRow';
import { billRoute, resultsRoute } from '../src/navigation/routes';
import TestRenderer from 'react-test-renderer';
import { FixedPage } from '../src/design/layout';
import { ContentUnavailable } from '../src/design/states';
import { loadProfile, type Loaded } from '../src/features/Person';
import {
  PersonInterests,
  PersonVotes,
} from '../src/features/people/PersonLists';

jest.mock('../src/features/Person', () => ({ loadProfile: jest.fn() }));
jest.mock('expo-router', () => ({
  useIsPreview: () => false,
  Link: Object.assign(({ children }: { children?: unknown }) => children, {
    Trigger: ({ children }: { children?: unknown }) => children,
    Preview: () => null,
    Menu: () => null,
    MenuAction: () => null,
  }),
  useSegments: () => [],
  useLocalSearchParams: () => ({ slug: 'fixture-member' }),
}));

const loaded = (status: string, partial = false) =>
  ({
    profile: {
      blocks: {
        votes: { status, data: null, partial },
        interests: { status, data: null, partial },
      },
    },
  }) as Loaded;

const pages = [
  ['votes', PersonVotes, 'No voting summary is held for this person'],
  [
    'declared interests',
    PersonInterests,
    'No register file is held for this person',
  ],
] as const;

test.each(pages)(
  '%s: a failed block offers retry without claiming an empty record',
  async (_kind, Page) => {
    jest.mocked(loadProfile).mockReset().mockResolvedValue(loaded('error'));
    let view!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      view = TestRenderer.create(<Page />);
    });
    const error = view.root.findByType(ContentUnavailable);
    expect(error.props.title).toMatch(/Couldn’t load/);
    // The state clears a clear bar beside a vertical bar (FixedPage).
    expect(view.root.findByType(FixedPage).props.testID).toMatch(
      /^person-(votes|interests)-screen$/,
    );
    expect(error.props.action.label).toBe('Try again');
    jest.mocked(loadProfile).mockResolvedValue(loaded('missing'));
    await act(async () => error.props.action.onPress());
    expect(loadProfile).toHaveBeenCalledTimes(2);
    expect(view.root.findByType(ContentUnavailable).props.title).not.toMatch(
      /Couldn’t load/,
    );
    await act(async () => view.unmount());
  },
);

test.each(pages)(
  '%s: missing data describes coverage rather than declaring no records',
  async (_kind, Page, title) => {
    jest.mocked(loadProfile).mockResolvedValue(loaded('missing'));
    let view!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      view = TestRenderer.create(<Page />);
    });
    expect(view.root.findByType(ContentUnavailable).props.title).toBe(title);
    await act(async () => view.unmount());
  },
);

test.each(pages)(
  '%s: an unreadable partial catalogue is explained and can be retried',
  async (_kind, Page) => {
    jest.mocked(loadProfile).mockResolvedValue(loaded('missing', true));
    let view!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      view = TestRenderer.create(<Page />);
    });
    const state = view.root.findByType(ContentUnavailable);
    expect(state.props.body).toBe('Some records could not be read.');
    expect(state.props.action.label).toBe('Try again');
    await act(async () => view.unmount());
  },
);

async function recentVotes(empty = false) {
  const member = loaded('ready');
  const vote = {
    name: 'Housing Bill 2026',
    stage: 'Second reading',
    date: '2026-06-04',
    jur: 'federal',
  };
  Object.assign(member.profile.blocks.votes, {
    sources: [
      {
        label: 'They Vote For You',
        url: 'https://theyvoteforyou.org.au/',
        licence: 'ODbL',
      },
    ],
    data: {
      total: 200,
      jurisdictions: ['federal', 'vic'],
      latestDivisionDateByJurisdiction: {},
      for: empty
        ? []
        : [
            {
              ...vote,
              billKey: 'au-federal-r7534',
              division_key: 'federal-representatives-300',
            },
            { ...vote, name: 'Education Bill 2026', jur: 'vic', billKey: null },
          ],
      against: empty
        ? []
        : [{ ...vote, name: 'Rural Bill 2026', billKey: null }],
      method: 'Only recorded divisions.',
    },
  });
  jest.mocked(loadProfile).mockReset().mockResolvedValue(member);
  let view!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    view = TestRenderer.create(<PersonVotes />);
  });
  return view;
}
test('recent votes distinguish the sample from all divisions and keep the bill, state and federal destinations', async () => {
  const view = await recentVotes();
  const rows = view.root.findAllByType(MemberVoteRow);
  expect(rows).toHaveLength(3);
  expect(rows[0]!.props.href).toEqual(
    billRoute('au-federal-r7534', undefined, {
      section: 'divisions',
      division: 'federal-representatives-300',
    }),
  );
  expect(rows[1]!.props.href).toEqual(
    resultsRoute('all', { q: 'Education Bill 2026' }),
  );
  expect(rows[1]!.props.url).toBeUndefined();
  expect(rows[2]!.props.url).toBe(
    'https://theyvoteforyou.org.au/search?query=Rural%20Bill%202026',
  );
  expect(
    view.root.findAllByProps({ testID: 'person-votes-scope' })[0]!.props
      .children,
  ).toContain('3 recent votes on bills out of 200 recorded divisions');
  await act(async () => view.unmount());
});
test('recent votes recover from a search and side filter together, including the native field', async () => {
  const view = await recentVotes();
  const picker = () => view.root.findByType(SegmentedPicker);
  const search =
    view.root.findByType(RouteOptions).props.options.headerSearchBarOptions;
  const clearText = jest.fn();
  search.ref.current = { clearText };
  await act(async () => {
    picker().props.onChange('against');
    search.onChangeText({ nativeEvent: { text: 'Housing' } });
  });
  const empty = view.root.findByType(ContentUnavailable);
  expect(empty.props.title).toBe('No matching recent votes');
  expect(empty.props.action.label).toBe('Clear filters');
  await act(async () => empty.props.action.onPress());
  expect(clearText).toHaveBeenCalledTimes(1);
  expect(picker().props.value).toBe('all');
  expect(view.root.findAllByType(MemberVoteRow)).toHaveLength(3);
  await act(async () => view.unmount());
});
test('recent votes with no bill examples keep the division count without suggesting a filter failed', async () => {
  const view = await recentVotes(true);
  expect(
    view.root.findByType(RouteOptions).props.options.headerSearchBarOptions,
  ).toBeUndefined();
  expect(view.root.findAllByType(SegmentedPicker)).toHaveLength(0);
  expect(view.root.findByType(ContentUnavailable).props.title).toBe(
    'No recent bill votes listed',
  );
  expect(view.root.findByType(ContentUnavailable).props.action).toBeUndefined();
  await act(async () => view.unmount());
});

test('register list distinguishes the preview and keeps a page link outside the grouped description', async () => {
  const member = loaded('ready');
  const url = 'https://www.aph.gov.au/register.pdf';
  Object.assign(member.profile.blocks.interests, {
    sources: [{ label: 'Register of interests', url }],
    data: {
      total: 14,
      source_url: url,
      ocr_rows: 0,
      buckets: {
        gifts: {
          count: 14,
          items: [
            {
              description: 'Example',
              holder: 'spouse',
              kind: 'statement',
              page: 4,
            },
          ],
        },
      },
    },
  });
  jest.mocked(loadProfile).mockReset().mockResolvedValue(member);
  let view!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    view = TestRenderer.create(<PersonInterests />);
  });
  const content = view.root
    .findAllByType(NativeText)
    .map((n) => [n.props.children].flat().join(''))
    .join(' ');
  expect(content).toContain('Showing 1 of 14 entries.');
  expect(content).toContain('1 of 14');
  const button = view.root.find(
    (n) =>
      n.props.testID === 'register-source-gifts-0' &&
      typeof n.props.onPress === 'function',
  );
  expect(button.props.accessibilityLabel).toContain('page 4');
  expect(button.props.accessibilityRole).toBe('link');
  await act(async () => view.unmount());
});
