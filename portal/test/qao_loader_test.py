"""Stubbed HTTP exercises QAO paging, resume, policy, shrink and licence guards."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from parli.ingest.qao_reports import Client, Held, INDEX, SITE, COPYRIGHT, acquire, guard_count, parse_index, parse_report
from parli.ingest.qao_reports import reparse_cache
from scripts.export_audit import plan_export, public_html_fields, public_recommendations, validate_record
from unittest.mock import patch


def card(number=1, title="Example audit", subtitle=False, date="2 January 2026"):
    field = "subtitle" if subtitle else "report-version"
    return f'''<div class="views-row"><div class="field--name-field-{field}">Report {number}: 2025–26</div>
    <div class="field--name-node-title"><a href="/reports-parliament/example-{number}">{title}</a></div>
    <div class="field--name-field-tabled-date"><time datetime="2026-01-01T23:30:00Z">Tabled date: {date}</time></div>
    <div class="field--name-field-sectors"><div class="field__item">Health</div></div></div>'''


def listing(number=1, more=False):
    return '<div class="view-reports-to-parliament">' + card(number, subtitle=number == 2) + (f'<a rel="next" href="?page=1">Next</a><li class="pager__item--last"><a href="?page=1">Last</a></li>' if more else '') + '</div>'


def detail(exception=""):
    return f'''<h1>Example audit</h1><main><p>{exception}</p>
    <a href="/sites/default/files/report.pdf">Download full report PDF</a>
    <div class="field--name-field-entities-audited"><div class="field__item">Queensland Health</div><div class="field__item">Jane Citizen</div></div>
    <h2>2. Recommendations</h2><div class="field--name-field-text"><table><tr>
    <td><p>We recommend that Queensland Health:</p><ol start="3"><li>improves <em>its records</em>.<ul><li>Keep redactions.</li></ul></li><li value="7">reports progress.</li></ol></td><td>Agree. Jane Citizen responded.</td></tr></table></div></main>'''


class Response:
    def __init__(self, body, status=200, headers=None):
        self.text, self.status_code = body, status
        self.headers = headers or {"Content-Type": "text/html"}


class Session:
    def __init__(self, fail=None):
        self.calls, self.fail = [], fail
        self.responses = {SITE + '/robots.txt': Response('User-agent: *\nCrawl-delay: 3\n'),
            COPYRIGHT: Response('<main>Unless otherwise noted, Creative Commons Attribution 4.0. State of Queensland. Keep the copyright notice.</main>'),
            INDEX: Response(listing(more=True)), INDEX + '?page=1': Response(listing(2)),
            INDEX + '/example-1': Response(detail()), INDEX + '/example-2': Response(detail('© Private Company. All rights reserved.'))}
    def get(self, url, **kwargs):
        self.calls.append(url)
        if url == self.fail: return Response('unavailable', 500)
        return self.responses[url]


class Tests(unittest.TestCase):
    def test_moved_report_index_and_search_pager(self):
        self.assertEqual(INDEX, SITE + '/reports-parliament')
        row = card(10, 'Water 2026', date='16 December 2026').replace(
            '/reports-parliament/example-10', '/reports-parliament/water-2026'
        ).replace('2025–26', '2026–27')
        page = f'''<main><div class="view-search-api view-display-id-block_news">{card(1)}</div>
        <div class="view view-search-api view-display-id-block_reports">
        {row}<a rel="next" href="?page=1">Next page</a>
        <a class="page-link" href="?page=30" title="Go to last page">Last page</a>
        </div></main>'''
        rows, nxt, last = parse_index(page, INDEX)
        self.assertEqual([r['id'] for r in rows], ['qao-2026-27-10'])
        self.assertEqual(rows[0]['canonical_url'], INDEX + '/water-2026')
        self.assertEqual(rows[0]['tabled_date'], '2026-12-16')
        self.assertEqual((nxt, last), (INDEX + '?page=1', 30))
        with self.assertRaises(Held):
            parse_index(page.replace('block_reports', 'block_news'), INDEX)

    def temp(self):
        state = ROOT / 'scripts/state/qao'; state.mkdir(parents=True, exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=state); self.addCleanup(tmp.cleanup)
        return Path(tmp.name)

    def test_paging_resume_idempotence_and_licence_exception(self):
        root = self.temp(); out = root / 'snapshot.json'; checkpoint = root / 'checkpoint'
        failed = Session(fail=INDEX + '/example-2'); client = Client(failed, sleep=lambda _: None, clock=lambda: 0)
        with self.assertRaises(Held): acquire(out, checkpoint, client)
        self.assertFalse(out.exists())
        resumed = Session(); waits = []; client = Client(resumed, sleep=waits.append, clock=lambda: 0)
        data = acquire(out, checkpoint, client)
        self.assertEqual(data['count'], 2); self.assertEqual(data['listed'], 2)
        self.assertNotIn(INDEX + '/example-1', resumed.calls)
        self.assertEqual(resumed.calls.count(INDEX + '?page=1'), 1)
        self.assertTrue(all(w == 3 for w in waits)); self.assertEqual(client.requests, 5)
        self.assertEqual(data['listing_verified_pages'], 2)
        first, second = data['reports']; self.assertEqual(first['tabled_date'], '2026-01-02')
        self.assertEqual(first['entities'], ['Queensland Health'])
        self.assertEqual([r['number'] for r in first['recommendations']], [3, 7])
        self.assertEqual(first['recommendations'][0]['text'], 'improves its records. Keep redactions.')
        self.assertEqual(first['recommendations'][0]['addressed_to'], 'Queensland Health')
        self.assertNotIn('Agree', json.dumps(first['recommendations']))
        self.assertNotIn('Jane Citizen', json.dumps(first['recommendations']))
        self.assertTrue(second['licence']['body_skipped']); self.assertEqual(second['recommendations'], [])
        before = out.read_bytes(); acquire(out, checkpoint, Client(Session(), sleep=lambda _: None, clock=lambda: 0))
        self.assertEqual(before, out.read_bytes())
        payloads, manifest = plan_export(data, [{'id':'exact','name':'Queensland Health','jurisdiction':'qld'}, {'id':'fuzzy','name':'QUEENSLAND HEALTH','jurisdiction':'qld'}])
        exported = json.loads(payloads['reports-1.json'])['records']
        self.assertEqual(exported[0]['entity_links'], {'Queensland Health':'/subject/agency/exact'})
        federal, _ = plan_export(data, [{'id':'wrong-jurisdiction','name':'Queensland Health','jurisdiction':'federal'}])
        self.assertEqual(json.loads(federal['reports-1.json'])['records'][0]['entity_links'], {})
        self.assertEqual(manifest['licence_exceptions'], ['qao-2025-26-2'])
        self.assertEqual(len(payloads), 4)

    def test_shrink_guard_preserves_the_last_complete_snapshot(self):
        guard_count(98, 98, 100)
        for args in [(0,0,0), (97,97,100), (3,4,0)]:
            with self.assertRaises(Held): guard_count(*args)
        with self.assertRaises(Held): parse_index('<html>empty</html>', INDEX)
        root = self.temp(); out = root / 'snapshot.json'
        out.write_text('{"count":100,"keep":"last good snapshot"}')
        before = out.read_bytes()
        with self.assertRaisesRegex(Held, 'shrink'):
            acquire(out, root/'checkpoint', Client(Session(), sleep=lambda _:None, clock=lambda:0))
        self.assertEqual(out.read_bytes(), before)
        with self.assertRaisesRegex(Held, 'inside this checkout'):
            acquire('/tmp/qao-outside-checkout.json', root/'checkpoint', Client(Session(),sleep=lambda _:None))

    def test_resume_rechecks_second_page_membership_before_acceptance(self):
        root=self.temp();out=root/'snapshot.json';checkpoint=root/'checkpoint'
        with self.assertRaises(Held):
            acquire(out,checkpoint,Client(Session(fail=INDEX+'/example-2'),sleep=lambda _:None,clock=lambda:0))
        session=Session();session.responses[INDEX+'?page=1']=Response(listing(3))
        with self.assertRaisesRegex(Held,'changed.*page 2'):
            acquire(out,checkpoint,Client(session,sleep=lambda _:None,clock=lambda:0))
        self.assertFalse(out.exists());self.assertFalse((checkpoint/'complete.json').exists())
        self.assertIn(INDEX+'?page=1',session.calls)

    def test_saved_source_sections_cover_all_six_intro_split_reports(self):
        root=ROOT/'portal/test/fixtures/qao'
        expected={'qao-2020-21-14':6,'qao-2020-21-5':6,'qao-2021-22-1':7,
                  'qao-2021-22-2':5,'qao-2021-22-8':4,'qao-2022-23-6':7}
        rows=json.loads((root/'index.json').read_text())
        for rid,count in expected.items():
            with self.subTest(report=rid):
                row=next(r for r in rows if r['id']==rid)
                recs=parse_report((root/(rid+'.html')).read_text(),row)['recommendations']
                self.assertEqual([r['number'] for r in recs],list(range(1,count+1)))
                self.assertTrue(all(r['text'] and r['addressed_to'] for r in recs))
        self.assertEqual(sum(expected.values()),35)

    def test_advice_before_a_later_should_is_not_an_addressee(self):
        base = ROOT / 'portal/test/fixtures/qao'
        row = next(r for r in json.loads((base / 'index.json').read_text()) if r['id'] == 'qao-2021-22-2')
        report = parse_report((base / 'qao-2021-22-2.html').read_text(), row)
        original = report['recommendations']
        # Reproduce a cached snapshot in which "This should" in item 1
        # corrupted the label on all five items, even after a parser fix.
        copied = original[0]['text'].split(' should', 1)[0]
        self.assertTrue(copied.endswith('. This'))
        for rec in original:
            rec['addressed_to'] = copied
        snap = dict(complete=True, count=1, listed=1, reports=[report], generated_at='2026-12-24',
                    policy={'copyright_notice': 'QAO'})
        payloads, _ = plan_export(snap)
        public = json.loads(payloads['reports-1.json'])['records'][0]['recommendations']
        self.assertTrue(all(r['addressed_to'] == copied for r in original))
        self.assertEqual(public, [{**r, 'addressed_to': None} for r in original])

    def test_recipient_filter_requires_advice_from_the_same_html_source(self):
        rows = [
            ('that, when', 'We recommend that, when planning, all departments assess risks.'),
            ('We recommend councils', 'We recommend councils should report annually.'),
            ('they review costs. We also recommend agencies', 'We recommend they review costs. We also recommend agencies report.'),
            ('improve reporting on delays in the program. Agencies', 'improve reporting on delays in the program. Agencies should publish.'),
            ('Queensland Health', 'Queensland Health should monitor progress.'),
            ('St. George', 'St. George should monitor progress.'),
            ('that, when', 'Separate PDF text.'),
            ('We recommend elsewhere', 'Unrelated words.'),
        ]
        advice = [dict(addressed_to=name, text=text) for name, text in rows]
        advice[6]['provenance'] = 'pdf p.4'
        exported = public_recommendations(advice)
        self.assertEqual([r['addressed_to'] for r in exported[:4]], [None] * 4)
        self.assertEqual(exported[4:], advice[4:])

    def test_council_headings_survive_second_sentences_and_repeated_advice(self):
        brisbane = 'the Brisbane City Council'
        gold_coast = 'the Council of the City of Gold Coast'
        body = f'''<h1>Example audit</h1><main><h2>Recommendations</h2>
        <p>We recommend that {brisbane}:</p>
        <p>8. reviews the risks associated with its licensing inspection processes. It should consider additional inspections.</p>
        <p>9. ensures consistent adherence to its operating procedures.</p>
        <p>We recommend that {gold_coast}:</p>
        <p>10. improves its systems.</p>
        <p>11. ensures consistent adherence to its operating procedures.</p></main>'''
        row = parse_index(listing(), INDEX)[0][0]
        parsed = parse_report(body, row)
        self.assertEqual(parsed['entities'], [])
        items = parsed['recommendations']
        self.assertEqual([x['number'] for x in items], [8, 9, 10, 11])
        self.assertEqual(items[1]['text'], items[3]['text'])
        self.assertEqual([x['addressed_to'] for x in items], [brisbane, brisbane, gold_coast, gold_coast])
        cached = dict(parsed, id='qao-2018-19-17', canonical_url=INDEX + '/managing-consumer-food-safety-queensland',
                      page_sha256='59f92ebcc90b65470356b70e9a15b173418603adff1a925a3d3f64701f427643',
                      recommendations=[dict(x, addressed_to=None) for x in items])
        self.assertEqual(public_html_fields(cached), cached)

    def test_qualified_health_and_corrective_services_intros_are_not_subsequent_instructions(self):
        first = 'the Department of Health, in collaboration with hospital and health services'
        second = 'Queensland Corrective Services'
        body = f'''<h1>Example audit</h1><main><h2>Recommendations</h2>
        <p>We recommend that {first}:</p>
        <h4>Training</h4><p>1. identifies requirements. The requirements should address training.</p>
        <table><tr><td><p>We recommend that {second}:</p>
        <ol start="2"><li>improves planning. This should include targets.</li></ol></td>
        <td>We recommend that the Department of Education:</td></tr></table></main>'''
        report = parse_report(body, parse_index(listing(), INDEX)[0][0])
        self.assertEqual([x['addressed_to'] for x in report['recommendations']], [first, second])
        self.assertEqual(report['entities'], [])
        self.assertFalse(any('source_intro' in x for x in public_html_fields(report)['recommendations']))

    def test_separate_appendices_require_the_reviewed_report_page(self):
        row = dict(parse_report(detail(), parse_index(listing(), INDEX)[0][0]),
                   id='qao-2026-27-9', year='2026-27', number=9, title='Health 2026',
                   canonical_url=INDEX + '/health-2026', tabled_date='2026-12-10', recommendations=[],
                   page_sha256='9992463baf38f43d679eaaceb2b8af5ffafc4d232f825661173c1e5735baf560')
        projected = public_html_fields(row)
        links = projected['appendices']
        self.assertEqual([a['label'] for a in links],
                         ['A. Full responses from entities', 'E. Status of prior recommendations'])
        for letter, item in zip('AE', links):
            self.assertEqual(set(item), {'label', 'url'})
            self.assertTrue(item['url'].startswith(SITE + '/sites/default/files/2026-12/Health%202026'))
            self.assertTrue(item['url'].endswith('Appendix%20' + letter + '.pdf'))
        self.assertEqual(projected['recommendations'], [])
        self.assertNotIn('appendices', row)
        self.assertEqual(public_html_fields(projected), projected)
        validate_record(projected, public=True)
        for change in [dict(id='qao-2026-27-8'), dict(canonical_url=INDEX + '/changed'),
                       dict(tabled_date='2025-12-10'), dict(page_sha256='0' * 64),
                       dict(licence=dict(row['licence'], body_skipped=True))]:
            self.assertNotIn('appendices', public_html_fields(dict(projected, **change)))
        for change in [dict(page_sha256='0' * 64), dict(appendices=links[::-1]),
                       dict(appendices=[dict(links[0], text='Private response')])]:
            with self.assertRaisesRegex(Held, 'Unverified QAO appendix links'):
                validate_record(dict(projected, **change), public=True)

    def test_reviewed_headings_require_the_source_and_ordered_html_recommendations(self):
        row = dict(parse_index(listing(), INDEX)[0][0], id='qao-2026-27-1', year='2026-27',
                   canonical_url=INDEX + '/rehabilitating-reintegrating-prisoners')
        record = parse_report(detail(), row)
        record['page_sha256'] = 'aa17cc84201833bfa8f3e2b2cb3860247f96f11cd27764fe346225541be44ebf'
        record['recommendations'] = [dict(number=n, text=f'Fixture {n}.', source_text="QAO's text",
                                          addressed_to=None) for n in range(1, 6)]
        self.assertEqual(public_html_fields(record), record)
        # Synthetic advice exercises the reviewed layout without copying a report.
        with patch('scripts.export_audit.hashlib.sha256') as digest:
            digest.return_value.hexdigest.return_value = 'bef6c542eea9a825ab3bb6d18c0e015eb90bf3adb5719a4e013a99f1ef3aec97'
            projected = public_html_fields(record)
            digest.assert_called_once_with(b'Fixture 1.\nFixture 2.\nFixture 3.\nFixture 4.\nFixture 5.')
            self.assertEqual([r['source_intro'] for r in projected['recommendations']],
                             ['We recommend that Queensland Corrective Services:'] * 5)
            self.assertEqual(public_html_fields(projected), projected)
            validate_record(projected, public=True)
            for changes in [dict(page_sha256='0' * 64), dict(canonical_url=INDEX + '/changed'),
                            dict(id='qao-2026-27-2'), dict(recommendations=projected['recommendations'][::-1]),
                            dict(recommendations=[dict(r, provenance='pdf p.3') for r in projected['recommendations']])]:
                other = public_html_fields(dict(projected, **changes))
                self.assertFalse(any('source_intro' in r for r in other['recommendations']))
        with self.assertRaisesRegex(Held, 'Unverified recommendation introduction'):
            validate_record(projected, public=True)
        self.assertTrue(all(r['addressed_to'] is None for r in record['recommendations']))

    def test_status_report_separates_new_advice_from_prior_audits(self):
        row = dict(parse_index(listing(), INDEX)[0][0], id='qao-2026-27-2', number=2, year='2026-27',
                   canonical_url=INDEX + '/2026-status-auditor-generals-recommendations')
        old = 'Department of Justice and Attorney-General, now Department of Justice'
        summary = '<li>We made one recommendation to QPS to reopen these recommendations.</li>'
        advice = ('We recommend that Queensland Police Service reopens the recommendations from '
                  '<em>Regulating firearms</em> (Report 8: 2020–21) that remain incomplete.')
        cell = f'<table><tr><td><p><strong>Recommendation 1</strong></p><p style="color:black;">{advice}</p></td></tr></table>'
        body = f'''<h1>Example audit</h1><main><ul>{summary}</ul>
        <h3>Implementation status for Regulating firearms</h3>
        <p>Recommendation 1 – historical assessment</p><p>We recommended that QPS review controls.</p>
        {cell}<h3>Implementation status for Minimising gambling harm</h3>
        <p>Minimising gambling harm (Report 9: 2023–24) examined whether the {old} (the department), effectively minimised harm.</p>
        </main>'''
        parsed = parse_report(body, row)
        self.assertEqual(parsed['entities'], [])
        item, = parsed['recommendations']
        self.assertEqual(item['number'], 1)
        self.assertEqual(item['addressed_to'], 'Queensland Police Service')
        self.assertEqual(item['html'], '<p>' + advice + '</p>')
        self.assertEqual(item['text'], advice.replace('<em>', '').replace('</em>', ''))
        self.assertEqual(parse_report(body.replace(summary, ''), row)['recommendations'], [])
        self.assertEqual(parse_report(body, dict(row, id='qao-2026-27-3'))['recommendations'], [])
        skipped = parse_report(body.replace('<main>', '<main><p>© Private Company. All rights reserved.</p>'), row)
        self.assertTrue(skipped['licence']['body_skipped'])
        self.assertEqual(skipped['recommendations'], [])
        for replacement in ('', cell + cell, cell.replace('</td>', '</td><td>Response</td>'),
                            cell.replace('</td>', '<ul><li>More advice.</li></ul></td>')):
            with self.assertRaisesRegex(Held, 'one QPS recommendation'):
                parse_report(body.replace(cell, replacement), row)

    def test_status_legacy_advice_requires_reviewed_html_and_preserves_existing_text(self):
        record = dict(id='qao-2026-27-2', canonical_url=INDEX + '/2026-status-auditor-generals-recommendations',
                      page_sha256='9b4e5ff677c689cf6a17de6d4c32c8a492163edd56b706a91f665aa9392629e1',
                      entities=['Department of Justice and Attorney-General, now Department of Justice'],
                      licence={'body_skipped': False}, recommendations=[])
        updated = public_html_fields(record)
        self.assertEqual(updated['entities'], [])
        item, = updated['recommendations']
        self.assertEqual((item['number'], item['provenance'], item['addressed_to']), (1, 'html', 'Queensland Police Service'))
        self.assertIn('Regulating firearms (Report 8: 2020–21)', item['text'])
        self.assertEqual(public_html_fields(updated), updated)
        self.assertEqual(record['recommendations'], [])
        for changes in [dict(page_sha256='0' * 64), dict(canonical_url=INDEX + '/changed'),
                        dict(id='qao-2026-27-1'), dict(licence={'body_skipped': True}),
                        dict(entities=['Queensland Health'], recommendations=[dict(item, text='Revised advice.')])]:
            other = dict(record, **changes)
            self.assertEqual(public_html_fields(other), other)

    def test_audit_scope_and_two_department_headings_stay_separate(self):
        first = 'Department of Families, Seniors, Disability Services and Child Safety'
        second = 'Department of Youth Justice and Victim Support'
        shared = f'the {first} and the {second}'
        body = f'''<h1>Example audit</h1><main><h3>What did we audit?</h3>
        <p>We audited:</p><ul><li>the {first} as the owner of the system and the IT service provider</li>
        <li>the {second} as the owner of some products and a partner in the program design.</li></ul>
        <h2>Recommendations</h2><table>
        <tr><td><p>We recommend that the {first}:</p>
        <ol><li>continues to monitor risks. This should include controls.</li></ol></td><td>Agree</td></tr>
        <tr><td><ol start="2"><li>undertakes a review. The results of this should inform plans.</li></ol></td></tr>
        <tr><td><ol start="3"><li>implements reviews.</li><li>enhances documentation.</li></ol></td></tr>
        <tr><td><p>We recommend that {shared}:</p>
        <ol start="5"><li>develop a vision. This should include outcomes.</li></ol></td></tr>
        </table></main>'''
        record = parse_report(body, parse_index(listing(), INDEX)[0][0])
        self.assertEqual(record['entities'], [first, second])
        recs = record['recommendations']
        self.assertEqual([r['addressed_to'] for r in recs], ['the ' + first] * 4 + [shared])
        self.assertEqual(recs[0]['text'], 'continues to monitor risks. This should include controls.')
        self.assertEqual(public_recommendations(recs), recs)

    def test_unify_legacy_heading_requires_reviewed_page_and_matching_advice(self):
        first = 'Department of Families, Seniors, Disability Services and Child Safety'
        second = 'Department of Youth Justice and Victim Support'
        old = [first + ' as the owner of the system', second + ' as the owner of some products']
        record = dict(id='qao-2026-27-7', canonical_url=INDEX + '/implementing-unify-system',
                      page_sha256='db0665e969aef2ea6f515896274e7643fba4146fad215018c29c8d810daa4cfd',
                      entities=old, licence={'body_skipped': False},
                      recommendations=[dict(number=n, text='New advice.', addressed_to=None) for n in range(1, 6)])
        updated = public_html_fields(record)
        self.assertEqual(updated['entities'], [first, second])
        self.assertEqual(updated['recommendations'], record['recommendations'])
        self.assertEqual(public_html_fields(dict(record, page_sha256='0' * 64))['entities'], old)
        self.assertEqual(public_html_fields(dict(record, entities=['Queensland Health']))['entities'], ['Queensland Health'])

    def test_explicit_recipients_do_not_create_auditees(self):
        transport = 'Department of Transport and Main Roads'
        police = 'Queensland Police Service'
        shared = f'the {transport} and {police}'
        scope = f'<p>This report examines how effectively the {transport} (TMR) and {police} (QPS) use data.</p>'
        body = f'''<h1>Example audit</h1><main><h2>Recommendations</h2><ol>
        <li>We recommend that, when establishing future initiatives, all departments: set goals.</li>
        <li>We recommend that, when establishing future initiatives, all departments establish a budget. This should last.</li>
        <li>We recommend that {police} strengthens planning. Staff should be consulted.</li>
        <li>We recommend that {shared}, through program governance arrangements, strengthen evaluation.</li>
        </ol></main>'''
        row = parse_index(listing(), INDEX)[0][0]
        report = parse_report(body, row)
        self.assertEqual(report['entities'], [])
        original = report['recommendations']
        self.assertEqual([r['addressed_to'] for r in original], ['all departments'] * 2 + [police, shared])
        cached = [dict(r, addressed_to=None) for r in original]
        cached[0]['addressed_to'] = 'that, when'
        cached[2]['addressed_to'] = cached[2]['text'].split(' should')[0]
        cached[3]['addressed_to'] = shared + ', through program governance arrangements'
        self.assertEqual(public_recommendations(cached), original)
        separate = [dict(cached[1], provenance='pdf p.3'), dict(cached[2], addressed_to='another body')]
        self.assertEqual(public_recommendations(separate), separate)
        named = parse_report(body.replace('<main>', '<main>' + scope), row)
        self.assertEqual(named['entities'], [transport, police])

    def test_cached_auditees_require_reviewed_page_and_respect_licence_and_jurisdiction(self):
        row = parse_index(listing(), INDEX)[0][0]
        record = dict(parse_report(detail(), row), id='qao-2026-27-8', number=8, year='2026-27',
                      canonical_url=INDEX + '/using-data-improve-road-safety', entities=[], recommendations=[],
                      page_sha256='5aa5a4bbbaa31df690f3428f4521e8da794cee11343c79225b331e69280825ff')
        transport = 'Department of Transport and Main Roads'
        police = 'Queensland Police Service'
        agencies = [dict(id='qps', name=police, jurisdiction='qld'), dict(id='other', name=transport, jurisdiction='federal')]

        def projected(**changes):
            snap = dict(complete=True, count=1, listed=1, reports=[dict(record, **changes)],
                        generated_at='2026-12-24', policy={'copyright_notice': 'QAO'})
            files, manifest = plan_export(snap, agencies)
            result = json.loads(files['reports-1.json'])['records'][0]
            self.assertEqual(result['entities'], json.loads(files['index.json'])['records'][0]['entities'])
            self.assertEqual(result['entities'], manifest['facets']['entity'])
            return result

        self.assertEqual(projected()['entities'], [transport, police])
        self.assertEqual(projected()['entity_links'], {police: '/subject/agency/qps'})
        self.assertEqual(record['entities'], [])
        self.assertEqual(projected(page_sha256='0' * 64)['entities'], [])
        self.assertEqual(projected(canonical_url=INDEX + '/another-report')['entities'], [])
        self.assertEqual(projected(entities=['Queensland Health'])['entities'], ['Queensland Health'])
        held = dict(record['licence'], body_skipped=True, status='exception')
        self.assertEqual(projected(licence=held)['entities'], [])

    def test_legacy_rec_cells_and_stated_counts_reconcile(self):
        root=ROOT/'portal/test/fixtures/qao';rows=json.loads((root/'index.json').read_text())
        for rid,count in {'qao-2016-17-1':6,'qao-2020-21-15':2,'qao-2021-22-18':5,
                          'qao-2022-23-17':8,'qao-2022-23-2':8,'qao-2024-25-13':5,'qao-2025-26-12':2}.items():
            with self.subTest(report=rid):
                row=next(r for r in rows if r['id']==rid)
                self.assertEqual(len(parse_report((root/(rid+'.html')).read_text(),row)['recommendations']),count)
        row=next(r for r in rows if r['id']=='qao-2021-22-18')
        html=(root/(row['id']+'.html')).read_text().replace('following 5 recommendations','following 6 recommendations')
        with self.assertRaisesRegex(Held,'page states 6, parsed 5'):parse_report(html,row)
        row=parse_index(listing(),INDEX)[0][0]
        with self.assertRaisesRegex(Held,'numbering mismatch'):
            parse_report('<h1>Example audit</h1><main><h2>Recommendations</h2><ol><li></li></ol></main>',row)

    def test_alphabetic_source_markers_survive_export(self):
        root=ROOT/'portal/test/fixtures/qao';rows=json.loads((root/'index.json').read_text())
        for rid in ('qao-2022-23-14','qao-2021-22-17'):
            with self.subTest(report=rid):
                row=next(r for r in rows if r['id']==rid);record=parse_report((root/(rid+'.html')).read_text(),row)
                html=''.join(r['html'] for r in record['recommendations'])
                self.assertIn('<ol type="a">',html)
                payloads,_=plan_export({'complete':True,'listed':1,'count':1,'reports':[record],
                    'generated_at':'2026-10-10T00:00:00Z','policy':{'copyright_notice':'© State of Queensland'}})
                self.assertIn('<ol type=\\"a\\">',payloads['reports-1.json'].decode())
        from bs4 import BeautifulSoup
        from parli.ingest.qao_reports import clean_markup
        markup=clean_markup(BeautifulSoup('<ol type="a" start="3" onclick="bad"><li value="5">Words</li></ol>','html.parser').ol)
        self.assertEqual(markup,'<ol type="a" start="3"><li value="5">Words</li></ol>')

    def test_source_bullet_styles_survive_parse_and_export(self):
        root=ROOT/'portal/test/fixtures/qao';rows=json.loads((root/'index.json').read_text())
        row=next(r for r in rows if r['id']=='qao-2021-22-2')
        record=parse_report((root/(row['id']+'.html')).read_text(),row)
        self.assertEqual([r['number'] for r in record['recommendations']],[1,2,3,4,5])
        payloads,_=plan_export({'complete':True,'listed':1,'count':1,'reports':[record],
            'generated_at':'2026-10-10T00:00:00Z','policy':{'copyright_notice':'© State of Queensland'}})
        exported=json.loads(payloads['reports-1.json'])['records'][0]
        for original,exported_rec in zip(record['recommendations'][:2],exported['recommendations'][:2]):
            self.assertIn('<ul style="list-style-type:disc">',original['html'])
            self.assertNotIn('<ol',original['html'])
            self.assertEqual(original['html'],exported_rec['html'])

    def test_plain_ordered_and_literal_markers_are_unchanged(self):
        from bs4 import BeautifulSoup
        from parli.ingest.qao_reports import clean_markup, SAFE_MARKUP, numeric_list
        cases={
            '<ol><li>First.</li><li>Second.</li></ol>':'<ol><li>First.</li><li>Second.</li></ol>',
            '<ol type="A" start="3"><li value="5">Words</li></ol>':'<ol type="A" start="3"><li value="5">Words</li></ol>',
            '<ul><li>A bullet.</li></ul>':'<ul><li>A bullet.</li></ul>',
            '<ol style="list-style-type:disc;color:red"><li>A bullet.</li></ol>':'<ul style="list-style-type:disc"><li>A bullet.</li></ul>',
            '<ol style="list-style-type:lower-alpha" start="3"><li>Words</li></ol>':'<ol type="a" start="3"><li>Words</li></ol>',
            '<ol style="list-style:none"><li>i. Literal.</li><li>ii. Literal.</li></ol>':'<ul style="list-style-type:none"><li>i. Literal.</li><li>ii. Literal.</li></ul>',
            '<ul><li style="list-style:none">• Printed bullet.</li></ul>':'<ul><li style="list-style-type:none">• Printed bullet.</li></ul>',
        }
        for source,expected in cases.items():
            with self.subTest(source=source):
                node=BeautifulSoup(source,'html.parser').find(['ol','ul'])
                markup=clean_markup(node);self.assertEqual(markup,expected)
                self.assertEqual(SAFE_MARKUP.sub('',markup),''.join(BeautifulSoup(markup,'html.parser').stripped_strings))
        self.assertFalse(numeric_list(BeautifulSoup('<ol style="list-style-type:disc"></ol>','html.parser').ol))
        self.assertTrue(numeric_list(BeautifulSoup('<ol></ol>','html.parser').ol))

    def test_unknown_notices_and_standalone_captions_fail_closed(self):
        row=parse_index(listing(),INDEX)[0][0]
        for notice in ('<figcaption>Image © Third Party.</figcaption>',
                       '<figcaption>Image © Third Party.<p>A caption with block markup.</p></figcaption>',
                       '<figcaption>Photo supplied by a third party.</figcaption>',
                       '<figcaption>Source: Private Image Library.</figcaption>',
                       '<div class="licence-notice">Restrictions apply; contact the publisher.</div>',
                       '<caption>Otherwise noted: reproduction requires approval.</caption>',
                       '<p>This report is licensed under Custom Reuse Terms 2.0.</p>',
                       '<figcaption>Use only under special rights granted by the provider.</figcaption>',
                       '<span>Copyright material licensed under CC BY-NC 4.0.</span>',
                       '<p>Copyright © State of Queensland. Additional reuse conditions apply.</p>'):
            with self.subTest(notice=notice):
                record=parse_report(detail()+notice,row)
                self.assertTrue(record['licence']['body_skipped']);self.assertEqual(record['recommendations'],[])
                self.assertEqual(record['entities'],[]);self.assertTrue(record['licence']['exceptions'])
        for notice in ('<p>Copyright © 2026 Queensland Audit Office.</p>',
                       '<p>This work is licensed under a Creative Commons Attribution 4.0 International licence.</p>',
                       '<a href="/copyright">Copyright ©</a>'):
            self.assertFalse(parse_report(detail()+notice,row)['licence']['body_skipped'])

    def test_quiet_hours(self):
        from parli.ingest.qao_reports import quiet_guard
        with patch('parli.ingest.qao_reports.datetime') as clock:
            for hour in (0,7,20,23):
                clock.now.return_value.hour = hour; quiet_guard()
            for hour in (8,12,19):
                clock.now.return_value.hour = hour
                with self.assertRaises(Held): quiet_guard()

    def test_legacy_numbered_paragraphs_keep_supporting_lists(self):
        row=parse_index(listing(),INDEX)[0][0]
        body='''<h1>Example audit</h1><main><p>The objective of our audit was to assess how well Queensland Health has planned its services.</p>
        <div class="field--name-field-recommendations"><div class="field__item">
        <h4>Queensland Health</h4><p>We recommend that Queensland Health:</p>
        <p>1. keeps <strong>source wording</strong>.</p><p>This includes:</p><ul><li>Preserving punctuation.</li></ul>
        <p>2. reports progress.</p></div></div></main>'''
        record=parse_report(body,row)
        self.assertEqual(record['entities'],['Queensland Health'])
        self.assertEqual([r['number'] for r in record['recommendations']],[1,2])
        self.assertEqual(record['recommendations'][0]['text'],'keeps source wording. This includes: Preserving punctuation.')
        self.assertIn('<strong>source wording</strong>',record['recommendations'][0]['html'])

    def test_number_column_and_copyright_context(self):
        row=parse_index(listing(),INDEX)[0][0]
        body='''<h1>Example audit</h1><main><p>We cannot understand third-party risks and have not undertaken testing.</p>
        <div class="field--name-field-recommendations"><p>We recommend Queensland Health:</p><table><tr>
        <td>4.</td><td><p>Preserve <em>the words</em>.</p><ul><li>Keep punctuation.</li></ul></td><td>Agree. Private person response.</td>
        </tr></table></div></main>'''
        record=parse_report(body,row)
        self.assertFalse(record['licence']['body_skipped'])
        self.assertEqual(len(record['recommendations']),1)
        rec=record['recommendations'][0]
        self.assertEqual((rec['number'],rec['addressed_to']),(4,'Queensland Health'))
        self.assertEqual(rec['text'],'Preserve the words. Keep punctuation.')
        self.assertNotIn('Private person',json.dumps(rec))
        excepted=parse_report(body.replace('</main>','<p>Image © Private Photographer, used under licence.</p></main>'),row)
        self.assertTrue(excepted['licence']['body_skipped']);self.assertEqual(excepted['recommendations'],[])
        excepted=parse_report(body.replace('</main>','<p>Copyright material licensed under CC BY-NC 4.0.</p></main>'),row)
        self.assertTrue(excepted['licence']['body_skipped']);self.assertEqual(excepted['recommendations'],[])

    def test_offline_reparse_verifies_raw_receipts(self):
        root=self.temp();out=root/'snapshot.json';checkpoint=root/'checkpoint'
        session=Session();session.responses[INDEX+'/example-1']=Response(detail().replace('\n','\r\n'))
        acquire(out,checkpoint,Client(session,sleep=lambda _:None,clock=lambda:0,cache=checkpoint/'http'))
        calls=list(session.calls);before=out.read_bytes();reparse_cache(out,checkpoint)
        self.assertEqual(out.read_bytes(),before);self.assertEqual(session.calls,calls)
        import hashlib
        raw=checkpoint/'http'/(hashlib.sha256((INDEX+'/example-1').encode()).hexdigest()+'.html')
        raw.write_text('tampered')
        with self.assertRaisesRegex(Held,'hash mismatch'):reparse_cache(out,checkpoint)
        self.assertEqual(out.read_bytes(),before)

    def test_challenge_robots_backoff_ceiling(self):
        session = Session(); session.responses[INDEX] = Response('<title>Just a moment...</title>', 403)
        client = Client(session, sleep=lambda _: None); client.policies()
        with self.assertRaisesRegex(Held, 'challenge'): client.get(INDEX)
        self.assertEqual(session.calls.count(INDEX), 1)
        session = Session(); session.responses[SITE+'/robots.txt'] = Response('User-agent: *\nDisallow: /reports-parliament\n')
        client = Client(session, sleep=lambda _: None); client.policies()
        with self.assertRaisesRegex(Held, 'disallows'): client.get(INDEX)
        self.assertNotIn(INDEX, session.calls)
        session = Session(fail=INDEX); waits=[]; client = Client(session,sleep=waits.append,clock=lambda:0)
        with self.assertRaises(Held): client.get(INDEX)
        self.assertEqual(session.calls.count(INDEX),4); self.assertTrue(10 in waits and 40 in waits)
        client.requests = 800
        with self.assertRaisesRegex(Held,'ceiling'): client.get(INDEX)


if __name__ == '__main__': unittest.main()
