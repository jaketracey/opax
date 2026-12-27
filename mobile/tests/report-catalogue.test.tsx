import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import * as Native from 'react-native';
import { Platform } from 'react-native';
import { decodeReport } from '../src/api/report-decoders';
import { ReportContent } from '../src/features/reports/ReportScreen';
import { Link, Text } from '../src/features/reports/report-ui';
import { openSource } from '../src/navigation/external';
import agency from './fixtures/reports/agency.json';

jest.mock('../src/api/runtime', () => ({}));
jest.mock('../src/navigation/external', () => ({ openSource: jest.fn() }));
jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));

const catalogue = 'https://tabled-papers.parliament.sa.gov.au/';
const fixture = (attachments?: string[]) =>
  decodeReport({
    ...agency,
    slug: 'agency-report-sa-sample-2025-26-tabled',
    jurisdiction: 'SA',
    body: 'Sample Board',
    title: 'Sample Board 2025-26 Annual report',
    date: '2026-10-14',
    date_basis: 'tabled',
    publisher: { name: 'Sample Board' },
    citation: { url: catalogue, document: 'Sample Board annual report' },
    facts: [],
    record: {
      status: 'catalogue_only',
      source_url: 'https://example.org/agency',
      catalogue_url: catalogue,
      tabled: attachments && {
        title: 'Board, Sample',
        subtitle: 'Annual report',
        date: '2026-10-14',
        attachments,
      },
    },
  });

test.each(['ios', 'android'])(
  '%s gives the catalogue search terms and names the files without inventing links',
  async (os) => {
    const previous = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
    const dimensions = jest
      .spyOn(Native, 'useWindowDimensions')
      .mockReturnValue({
        width: 320,
        height: 568,
        scale: 2,
        fontScale: 3.5,
      });
    try {
      const files = ['Sample report 2025–26.pdf', 'Appendix A.pdf'];
      let tree!: TestRenderer.ReactTestRenderer;
      await act(async () => {
        tree = TestRenderer.create(<ReportContent report={fixture(files)} />);
      });
      const selectable = tree.root
        .findAllByType(Text)
        .filter((n) => n.props.selectable)
        .map((n) => n.props.children);
      expect(selectable).toEqual(
        expect.arrayContaining(['Board, Sample', 'Annual report', ...files]),
      );
      expect(
        tree.root.findAllByType(Text).map((n) => n.props.children),
      ).toContain('Tabled 14 October 2026');
      const external = tree.root.findAllByType(Link).filter((n) => n.props.url);
      expect(external).toHaveLength(1);
      const link = external[0]!;
      expect(link.props.title).toContain('SA Parliament');
      expect(link.props.title).toContain('catalogue');
      const target = link.findAll(
        (n) =>
          n.props.accessibilityRole === 'link' &&
          typeof n.props.onPress === 'function',
      )[0]!;
      expect(target.props.accessibilityLabel).toContain('catalogue');
      await act(async () => {
        target.props.onPress();
      });
      expect(openSource).toHaveBeenCalledWith(catalogue, link.props.title);
    } finally {
      dimensions.mockRestore();
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: previous,
      });
    }
  },
);

test.each([
  { files: [], title: 'Board, Sample', hint: 'No attachment is listed' },
  {
    files: undefined,
    title: 'Sample Board',
    hint: 'Check the catalogue for attachments',
  },
])('catalogue recovery for $title', async ({ files, title, hint }) => {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<ReportContent report={fixture(files)} />);
  });
  const text = tree.root.findAllByType(Text).map((n) => n.props.children);
  expect(text).toContain(title);
  expect(text.join(' ')).toContain(hint);
  expect(text.join(' ')).not.toMatch(/PDF/i);
  expect(
    tree.root
      .findAllByType(Link)
      .filter((n) => n.props.url)
      .map((n) => n.props.url),
  ).toEqual([catalogue]);
});
