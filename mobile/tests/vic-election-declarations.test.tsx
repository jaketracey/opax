import { act } from 'react';
import { mockVic, renderVic, resetVic, words } from './vic-election-render';
import { apiClient } from '../src/api/runtime';
import { assertAllowedPath } from '../src/api/policy';
import { DeclaredMembers } from '../src/features/vic-election/DeclaredMembers';
import {
  declarationFor,
  decodeDeclarations,
  decodeSeat,
  vecIndex,
} from '../src/features/vic-election/decoders';
import region from '../scripts/fixtures/vic-election/southern-metropolitan.json';

const seat = decodeSeat(region);
const day = '2026-12-17';
const members = Array.from({ length: 5 }, (_, i) => ({
  name: `Candidate ${i + 1}`,
  party: 'Independent',
}));
const url = `${vecIndex}/region-election-page/region-summary-page/Southern-Metropolitan-Region-results`;
const snapshot = (overrides = {}) =>
  decodeDeclarations({
    election_day: '2026-11-28',
    source: 'Victorian Electoral Commission',
    licence: 'CC BY 4.0 (https://vec.vic.gov.au/legal)',
    index: vecIndex,
    fetched: day,
    seats: { [seat.name]: { chamber: 'vic_lc', url, members, ...overrides } },
  });

test('accepts only a dated complete Council declaration for the right region', () => {
  expect(() => assertAllowedPath('/vic-declarations-2026.json')).not.toThrow();
  expect(() => assertAllowedPath('/vic-declarations-2025.json')).toThrow();
  expect(declarationFor(snapshot(), seat, day)?.members).toEqual(members);
  expect(declarationFor(snapshot(), seat, '2026-12-16')).toBeNull();
  for (const bad of [
    { url: url.replace('Southern', 'Western') },
    { chamber: 'vic_la' },
    { members: members.slice(1) },
    { members: [members[0], ...members.slice(0, 4)] },
    { members: [{}, ...members.slice(1)] },
  ])
    expect(declarationFor(snapshot(bad), seat, day)).toBeNull();
});

test('only shows a district name when the official count, party and final contest agree', () => {
  resetVic();
  const d = mockVic.seat.record!.data;
  const address = `${vecIndex}/district-election-page/results-by-district/Albert-Park-District-results`;
  const contest = {
    date: '2026-11-28',
    kind: 'general',
    url: address,
    party: 'Independent',
    against: 'Other',
    share: 51,
    against_share: 49,
    margin: 1,
  };
  const row = {
    ...contest,
    chamber: 'vic_la',
    members: members.slice(0, 1),
    votes: 51,
    against_votes: 49,
  };
  const data = { ...snapshot(), seats: { [d.name]: row } };
  expect(declarationFor(data, d, day, contest)?.members).toEqual(row.members);
  expect(declarationFor(data, d, day)).toBeNull();
  expect(
    declarationFor(data, d, day, { ...contest, party: 'Other' }),
  ).toBeNull();
  expect(
    declarationFor(
      { ...data, seats: { [d.name]: { ...row, votes: 60 } } },
      d,
      day,
      contest,
    ),
  ).toBeNull();
});

test('read failure keeps an official source and retry restores all five names in order', async () => {
  resetVic();
  const get = jest
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({
      data: snapshot(),
      stale: true,
      savedAt: Date.parse(day),
    });
  Object.assign(apiClient, { get });
  const r = renderVic(<DeclaredMembers seat={seat} now={new Date(day)} />);
  await act(async () => {});
  expect(words(r)).toContain('2026 Victorian election results');
  expect(words(r)).not.toContain('Candidate 1');
  const retry = r.root.findByProps({ title: 'Try again' });
  await act(async () => retry.props.onPress());
  expect(get).toHaveBeenCalledTimes(2);
  const text = words(r);
  expect(text).toContain('Saved copy');
  expect(text.match(/Candidate \d/g)).toEqual(members.map((m) => m.name));
  expect(r.root.findByProps({ testID: 'vic-council-source' }).props.url).toBe(
    url,
  );
  act(() => r.unmount());
});
