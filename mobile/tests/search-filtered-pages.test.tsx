import { act } from 'react';
import { Platform } from 'react-native';
import TestRenderer from 'react-test-renderer';
import { recordSearch } from '../src/api/runtime';
import {
  ContentUnavailable,
  InlineError,
  LinkRow,
  Skeleton,
} from '../src/design/primitives';
import { AllResults, allLocal } from '../src/features/search/AllResults';
import { suggestionList } from '../src/features/search/ranking';
import { decodeRecords } from '../src/features/search/decoders';
import { defaultSpeechFilters } from '../src/features/search/filters';
import {
  GroupResults,
  useGroupList,
} from '../src/features/search/GroupResults';
import {
  groupKey,
  request,
  resetSearchSession,
  speechKey,
} from '../src/features/search/requests';
import {
  resetShownPages,
  useSpeechList,
} from '../src/features/search/speeches';
import { SpeechResults, SpeechRow } from '../src/features/search/SpeechResults';
import { roster } from './pinned';

jest.mock('../src/api/runtime', () => ({
  recordSearch: { search: jest.fn() },
  catalogs: {},
}));
jest.mock('expo-router', () => ({
  useSegments: () => [],
  Link: Object.assign(({ children }: { children: unknown }) => children, {
    Trigger: ({ children }: { children: unknown }) => children,
    Preview: () => null,
    Menu: () => null,
    MenuAction: () => null,
  }),
}));

const recover = {
  onAsk: jest.fn(),
  onAll: jest.fn(),
  onClearFilters: jest.fn(),
  onUnquote: jest.fn(),
  onSpeeches: jest.fn(),
};
const q = 'fixture';
const filters = defaultSpeechFilters;
function page(kind: 'speech' | 'grant', n: number, eligible: boolean) {
  const record = { kind, title: 'Test record', resource: '', snippet: '' };
  const data = decodeRecords({
    query: q,
    kind,
    sort: 'relevance',
    page: n,
    per_page: 1,
    page_count: 2,
    total: 2,
    truncated: false,
    years: {},
    count: 1,
    results: [
      kind === 'speech'
        ? {
            ...record,
            slug: `speech-${n}`,
            speaker: roster.people[0]!.name,
            speaker_type: eligible ? 'member' : 'witness',
          }
        : eligible
          ? {
              ...record,
              slug: 'grant-program-federal-health',
              source: 'Grant program profile',
              href: '/money/grants?jur=federal&program=Health',
            }
          : { ...record, slug: 'grant-recipient' },
    ],
  });
  return { data, stale: false, savedAt: 1, asOf: null };
}

function Speeches({ all }: { all: boolean }) {
  const list = useSpeechList(q, filters, 'relevance', roster, 'rule');
  const common = { q, filters, roster: null, recover };
  return all ? (
    <AllResults
      {...common}
      speeches={list}
      sources={{ topics: [] }}
      onScope={jest.fn()}
      reports={{
        status: 'ready',
        result: {
          stale: false,
          savedAt: 1,
          asOf: null,
          data: {
            query: q,
            results: [],
            total: 0,
            page: 1,
            per_page: 20,
            warnings: [],
          },
        },
      }}
    />
  ) : (
    <SpeechResults {...common} list={list} sort="relevance" variant="list" />
  );
}

function Grants() {
  const list = useGroupList('grants', q);
  return <GroupResults group="grants" list={list} q={q} recover={recover} />;
}

const more = (tree: TestRenderer.ReactTestRenderer) =>
  tree.root
    .findAllByType(LinkRow)
    .find((r) => r.props.testID === 'results-more');

beforeEach(() => {
  jest.clearAllMocks();
  resetSearchSession();
  resetShownPages();
});

const originalPlatform = Platform.OS;
afterEach(() => {
  Platform.OS = originalPlatform;
});

test.each([
  ['ios', 'All'],
  ['ios', 'Speeches'],
  ['android', 'All'],
  ['android', 'Speeches'],
] as const)(
  '%s %s can reach a member after a page of witnesses, only on tap',
  async (platform, scope) => {
    Platform.OS = platform;
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      await request(speechKey(q, filters), async () =>
        page('speech', 1, false),
      );
      tree = TestRenderer.create(<Speeches all={scope === 'All'} />);
    });
    expect(tree.root.findAllByType(ContentUnavailable).length).toBe(0);
    expect(tree.root.findAllByType(SpeechRow)).toHaveLength(0);
    expect(recordSearch.search).not.toHaveBeenCalled();
    expect(more(tree)?.props.title).toBe('Check next page of speeches');
    jest.mocked(recordSearch.search).mockResolvedValue(page('speech', 2, true));
    await act(async () => more(tree)!.props.onPress());
    expect(recordSearch.search).toHaveBeenCalledTimes(1);
    expect(recordSearch.search).toHaveBeenCalledWith(
      q,
      expect.objectContaining({ kind: 'speech' }),
      2,
      'relevance',
    );
    expect(tree.root.findByType(SpeechRow).props.row.slug).toBe('speech-2');
    expect(more(tree)).toBeUndefined();
  },
);

test('a grant search can retry the next page without exposing an ineligible recipient', async () => {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    await request(groupKey('grants', q), async () => page('grant', 1, false));
    tree = TestRenderer.create(<Grants />);
  });
  expect(recordSearch.search).not.toHaveBeenCalled();
  expect(more(tree)?.props.title).toBe('Check next page of grants');
  let fail!: (error: Error) => void;
  jest.mocked(recordSearch.search).mockReturnValueOnce(
    new Promise((_resolve, reject) => {
      fail = reject;
    }),
  );
  await act(async () => more(tree)!.props.onPress());
  expect(tree.root.findByType(Skeleton).props.label).toBe(
    'Loading more grants',
  );
  expect(more(tree)).toBeUndefined();
  await act(async () => fail(new Error('offline')));
  expect(tree.root.findAllByType(ContentUnavailable).length).toBe(0);
  jest
    .mocked(recordSearch.search)
    .mockResolvedValueOnce(page('grant', 2, true));
  await act(async () => tree.root.findByType(InlineError).props.onRetry());
  expect(jest.mocked(recordSearch.search).mock.calls.map((c) => c[2])).toEqual([
    2, 2,
  ]);
  expect(tree.root.findAllByType(LinkRow).map((r) => r.props.testID)).toEqual([
    'results-grants-0',
  ]);
});

test('after the last filtered page, distinguish unavailable matches from a spelling error', async () => {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    await request(speechKey(q, filters), async () => page('speech', 1, false));
    tree = TestRenderer.create(<Speeches all={false} />);
  });
  jest.mocked(recordSearch.search).mockResolvedValue(page('speech', 2, false));
  await act(async () => more(tree)!.props.onPress());
  expect(more(tree)).toBeUndefined();
  expect(tree.root.findByType(ContentUnavailable).props.title).toBe(
    'Matches unavailable in the app',
  );
  expect(tree.root.findByType(ContentUnavailable).props.action.label).toBe(
    'Show all results',
  );
});

test('See all counts the Top hit once and only offers a link for unseen rows', () => {
  const topics = Array.from({ length: 5 }, (_, i) => ({
    title: `Fixture ${i}`,
    description: '',
    slug: `fixture-${i}`,
  }));
  const local = allLocal(q, { topics });
  expect(local.top).toHaveLength(1);
  expect(local.groups[0]?.rows).toHaveLength(4);
  expect(local.groups[0]?.total).toBe(5);
  const suggestions = suggestionList(q, { topics }, 1);
  expect(suggestions.groups[0]).toMatchObject({ total: 5, hasMore: true });
  const visible = suggestionList(q, { topics: topics.slice(0, 2) }, 1);
  expect(visible.groups[0]).toMatchObject({ total: 2, hasMore: false });
});
