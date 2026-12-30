import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import { mountTide } from '../public/tide.js';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const parsed = ts.createSourceFile('app.js', app, ts.ScriptTarget.Latest, true);
const fn = (name) => parsed.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === name).getText(parsed);
const constant = (name) => parsed.statements.find((n) => ts.isVariableStatement(n)
  && n.declarationList.declarations.some((d) => d.name.getText(parsed) === name)).getText(parsed);

const { searchHash, topicTideHTML, reportTideHTML } = new Function(
  'esc', 'coverageRuleHTML', 'sourceLineHTML',
  [constant('REPORT_TIDE_DECADES'), constant('REPORT_TOPIC'), fn('searchHash'),
    fn('reportTideSpan'), fn('topicTideHTML'), fn('reportTideHTML'),
    'return { searchHash, topicTideHTML, reportTideHTML };'].join('\n')
)(String, () => '', () => '');

const decades = [
  { slug: '1990s', label: '1993–99', from: 1993, to: 1999 },
  { slug: '2020s', label: '2020–26', from: 2020, to: 2026 },
];
const series = decades.map(({ slug }) => ({ decade: slug, count: 5, share: 0.2, labelled: 25 }));
const data = { decades, topics: { housing: series } };

function checkChart(root, state) {
  const links = root.querySelectorAll('a.topic-tide-decade, a.tide-decade');
  assert.equal(links.length, 2);
  links.forEach((a, i) => {
    const url = new URL(a.getAttribute('href'), 'https://opax.com.au');
    assert.equal(url.pathname, '/ask');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      view: 'search', kind: 'speech', q: 'housing', topic: 'housing',
      ...(state ? { state } : {}), from: String(decades[i].from), to: String(decades[i].to),
    });
  });
}

test('a topic decade searches only the federal speeches compared in the chart', () => {
  checkChart(JSDOM.fragment(topicTideHTML(data, 'housing', 'housing')), 'federal');
});

test('report periods carry the label as well as the federal speech scope', () => {
  const tide = series.map((point, i) => ({ ...point, decade: decades[i].label }));
  checkChart(JSDOM.fragment(reportTideHTML(tide, 'housing', 'housing')), 'federal');
});

test('Explore follows the selected parliament scope across switches and cached views', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(data));
  const root = new JSDOM('<main></main>').window.document.querySelector('main');
  const view = mountTide(root, { topics: { housing: 'Housing' }, searchHash });
  t.after(() => view.destroy());
  for (const scope of ['federal', 'all', 'federal']) {
    root.querySelector(`[data-tide-scope="${scope}"]`).click();
    await new Promise(resolve => setImmediate(resolve));
    checkChart(root, scope === 'federal' ? 'federal' : null);
  }
});
