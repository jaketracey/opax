"""VEC final declarations. Synthetic HTML from the committed ballot and declared names, no network."""
import json
import re
import sys

import pytest

from scripts import fetch_vec_results as vec


def test_2026_declarations(tmp_path, monkeypatch):
    source = json.loads(vec.OUT.with_name('vic-results-2026.json').read_text())
    output = tmp_path / 'results.json'
    monkeypatch.setattr(sys, 'argv', ['vec', '--year', '2026', '--cache', str(tmp_path), '--offline', '--out', str(output)])

    def cached(url):
        return tmp_path / (re.sub('[^a-z0-9]+', '-', url.removeprefix(vec.VEC).lower()).strip('-') + '.html')

    for kind, area in [('districts', 'District'), ('regions', 'Region')]:
        count = len(source[kind])
        cards = [f'Declared / Final {count} / {count} (100%)']
        for name, raw in source[kind].items():
            row = raw.get('general', raw)
            url = row['url']
            members = row['members'] if kind == 'regions' else [{'name': row['elected'], 'party': row['party']}]
            cards.append(f'<a class="results-tablet-card" data-area-name="{name} {area}" href="{url.removeprefix(vec.VEC)}">')
            title = 'Elected member' if kind == 'districts' else 'Elected members'
            html = f'<div><h2>{title}</h2>'
            for member in members:
                label, party = member['name'], member['party']
                cards.append(f'<span class="results-area__elected-name">{label}, {party}</span>')
                html += f'<b>{label}</b><em>{party}</em>'
            cards.append('</a>')
            html += '</div>'
            if kind == 'districts':
                html += f'''<h2>Two candidate preferred vote</h2><table><tr><td>Indicative only</td></tr></table>
                <h2>Preference distribution results</h2><table>
                <tr><th>Candidate</th><th>Party</th><th>Votes after distribution</th><th>% votes</th></tr>
                <tr><td>Other</td><td>{row["against"]}</td><td>{row["against_votes"]}</td><td>{row["against_share"]}%</td></tr>
                <tr><td>{label}</td><td>{party}</td><td>{row["votes"]:,}</td><td>{row["share"]}%</td></tr></table>'''
            cached(url).write_text(html)
        cached(vec.RESULTS + '/' + area.lower() + '-election-page').write_text(''.join(cards))
    vec.main()
    published = output.read_bytes()
    result = json.loads(published)
    assert len(result['sha256']) == 98
    assert result['districts'] == source['districts'] and result['regions'] == source['regions']
    seat = cached(source['districts']['Albert Park']['general']['url'])
    index = cached(vec.RESULTS + '/region-election-page')
    for file, old, new in [(seat, '52.08%', '59%'), (seat, 'Andrew', 'Another'), (index, '100%', '99%')]:
        html = file.read_text()
        assert old in html
        file.write_text(html.replace(old, new))
        with pytest.raises(ValueError):
            vec.main()
        assert output.read_bytes() == published
        file.write_text(html)
