"""Fetch completed VEC district results for the 2022 or 2026 Victorian state election
into scripts/hubs/vic-results-<year>.json. The default 2022 mode also includes
subsequent by-elections and the Narracan supplementary poll; 2026 mode does not.

For 2026, check 88 districts and eight regions against the VEC declaration
indexes and the published ballot. Read the final two-candidate distribution,
which can differ from the indicative pair. Keep the elected names only. VEC website material is CC BY 4.0 (https://vec.vic.gov.au/legal).

    python3 -I scripts/fetch_vec_results.py [--cache DIR] [--offline]
    python3 -I scripts/fetch_vec_results.py --year 2026 --election-day 2026-11-28

2022 traps: Narracan's 2023 supplementary poll replaces its failed 2022 district poll;
later by-elections are historical context, never 2026 results. Preference
distributions can stop with more than two candidates: use the inline or linked
two-candidate count, not the first two distribution rows. Column order varies.
The margin is winner share minus 50, not the gap between candidates. This parser
requires an elected member and completed two-candidate count; it does not ingest
live tallies or project winners. A changed page shape fails before replacing data.
"""
import argparse, hashlib, html, json, re, sys, time, urllib.request
from datetime import date
from pathlib import Path

VEC = 'https://www.vec.vic.gov.au'
INDEX = VEC + '/results/state-election-results/2022-state-election-results'
BY_ELECTIONS = VEC + '/results/state-election-results/state-by-elections-timeline'
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parli.ingest import http as source_http
OFFLINE = False
LAST_REQUEST = 0.0
OUT = Path(__file__).parent / 'hubs' / 'vic-results-2022.json'
# Held since the 26 November 2022 general election. The Narracan supplementary
# election replaced its 2022 district poll, which failed when a candidate died.
SINCE_2022 = [
    ('Narracan', '2023-01-28', 'supplementary', '/narracan-district-supplementary-election-results'),
    ('Warrandyte', '2023-08-26', 'by-election', '/warrandyte-district-by-election-results/results-by-district/warrandyte-district-results'),
    ('Mulgrave', '2023-11-18', 'by-election', '/mulgrave-district-by-election-results/results-by-district/mulgrave-district-by-election-results'),
    ('Prahran', '2025-02-08', 'by-election', '/prahran-district-results/results-by-district/prahran-district-results'),
    ('Werribee', '2025-02-08', 'by-election', '/werribee-district-results/results-by-district/werribee-district-results'),
    ('Nepean', '2026-05-02', 'by-election', '/nepean-by-election-results/results-by-district/nepean-district-results'),
]
PARTIES = {
    'Australian Labor Party - Victorian Branch': 'Labor', 'Australian Labor Party': 'Labor',
    'Liberal': 'Liberal', 'The Nationals': 'Nationals', 'National Party of Australia - Victoria': 'Nationals',
    'Australian Greens': 'Greens', '': 'Independent',
}


def fetch(url, cache):
    global LAST_REQUEST
    name = re.sub(r'[^a-z0-9]+', '-', url.lower().split('vec.vic.gov.au', 1)[1]).strip('-') + '.html'
    path = cache / name
    if not path.exists():
        if OFFLINE:
            raise ValueError(f'Offline cache miss: {url}')
        source_http.ensure_allowed(url)
        time.sleep(max(0, 1.05 - (time.monotonic() - LAST_REQUEST)))
        # No retries, proxies or automatic redirects; stop on the first refusal.
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, req, fp, code, msg, headers, newurl):
                raise ValueError(f'Redirect refused: {url}')
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
        req = source_http.Request(url)
        LAST_REQUEST = time.monotonic()
        with opener.open(req, timeout=60) as r:
            body = r.read()
            source_http.check_response(url, r.status, body, r.headers)
            if r.status != 200:
                raise ValueError(f'HTTP {r.status}: {url}')
            path.write_bytes(body)
    body = path.read_bytes()
    return body.decode('utf-8', 'replace'), hashlib.sha256(body).hexdigest()


def cells(row):
    return [html.unescape(re.sub(r'<[^>]+>', '', c)).strip() for c in re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)]


def party(label):
    label = re.sub(r'\s+', ' ', label).strip()
    return PARTIES.get(label, label)


def two_candidate(page, url, cache):
    """The VEC's two-candidate preferred count, used where the preference
    distribution stopped early (an absolute majority before two remained)."""
    inline = page.split('<h3>Two candidate preferred vote</h3>', 1)
    table = inline[1].split('<h3>', 1)[0].split('</table>', 1)[0] if len(inline) == 2 else ''
    head = [re.sub(r'<[^>]+>', '', h).strip() for h in re.findall(r'<th[^>]*>(.*?)</th>', table, re.S)]
    rows = [r for r in (cells(r) for r in re.findall(r'<tr>(.*?)</tr>', table, re.S)) if len(r) == 4]
    if len(rows) == 2 and 'Party' in head:  # printed inline; column order varies by page
        return [{'party': party(r[head.index('Party')]), 'share': float(r[3].rstrip('%'))} for r in rows], None
    link = re.search(r'href="([^"]*2cp-results-by-voting-centre)"', page, re.I)
    if not link:
        raise ValueError(f'No two-candidate count on {url}')
    body, _ = fetch(VEC + link.group(1), cache)
    rows = [[html.unescape(re.sub(r'<[^>]+>', '', c)).strip() for c in re.findall(r'<t[hd][^>]*>(.*?)</t[hd]>', r, re.S)]
            for r in re.findall(r'<tr.*?</tr>', body.split('<main', 1)[-1], re.S)]
    parties, shares = rows[1], next(r for r in rows if r and r[0].startswith('Percentage of formal vote'))
    return [{'party': party(parties[i]), 'share': float(shares[i].rstrip('%'))} for i in (1, 2)], VEC + link.group(1)


def parse(page, url, cache):
    elected = re.search(r'<h3>Elected member</h3>\s*<p>\s*<b>(.*?)</b>(?:\s*<br\s*/?>\s*<em>(.*?)</em>)?', page, re.S)
    if not elected:
        raise ValueError(f'No elected member on {url}')
    final = page.split('Results after distribution of preferences', 1)
    table = final[1].split('</table>', 1)[0] if len(final) == 2 else ''
    rows = [c for c in (cells(r) for r in re.findall(r'<tr>(.*?)</tr>', table, re.S)) if len(c) == 4]
    count, basis, source = [{'party': party(c[1]), 'share': float(c[3].rstrip('%'))} for c in rows], 'distribution', None
    if len(count) != 2:
        count, source = two_candidate(page, url, cache)
        basis = 'two-candidate count'
    count.sort(key=lambda r: -r['share'])
    surname, _, given = html.unescape(elected.group(1)).partition(',')
    winner_party = party(html.unescape(elected.group(2) or ''))
    if count[0]['party'] != winner_party:
        raise ValueError(f'Elected member is not first in the final count on {url}')
    # The winning margin is the winner's two-candidate share above 50%, as the
    # VEC's "districts with winning margins" maps use it.
    out = {'elected': f'{given.strip()} {surname.strip().title()}'.strip(), 'party': winner_party,
           'share': count[0]['share'], 'against': count[1]['party'], 'against_share': count[1]['share'],
           'margin': round(count[0]['share'] - 50, 2), 'basis': basis}
    if source:
        out['two_candidate_url'] = source
    return out


RESULTS = VEC + '/results/2026-results'
NOMINATED_PARTY = {
    'Liberal': 'Liberal Party of Australia - Victorian Division',
    'The Nationals': 'National Party of Australia - Victoria',
    'The Greens': 'Australian Greens Victoria',
    'Australian Labor Party': 'Australian Labor Party - Victorian Branch',
    'One Nation Victoria': 'One Nation Victoria',
}


def distribution(doc, winner, label):
    """The final distribution can have a different opponent to the indicative 2CP."""
    heading = next((h for h in doc.select('h2') if h.get_text(strip=True) == 'Preference distribution results'), None)
    table = heading.find_next('table') if heading else None
    rows = [[c.get_text(' ', strip=True) for c in tr.select('td,th')] for tr in table.select('tr')] if table else []
    if len(rows) != 3 or rows[0] != ['Candidate', 'Party', 'Votes after distribution', '% votes']:
        raise ValueError(f'{label}: expected final two-candidate distribution')
    counts = []
    for name, affiliation, votes, percent in rows[1:]:
        if not re.fullmatch(r'\d+(?:\.\d{1,2})?%', percent):
            raise ValueError(f'{label}: invalid share')
        counts.append((int(votes.replace(',', '')), name, affiliation, float(percent[:-1])))
    counts.sort(reverse=True)
    (votes, name, affiliation, share), (other, _, against, other_share) = counts
    if (votes <= other or other < 0 or (name, affiliation) != winner or share <= 50 or
            any(abs(100 * r[0] / (votes + other) - r[3]) > 0.00501 for r in counts)):
        raise ValueError(f'{label}: final distribution disagrees with elected member or votes')
    return dict(share=share, against=against or 'Independent', against_share=other_share,
                margin=round(share - 50, 2), basis='distribution', votes=votes, against_votes=other)


def declarations_2026(cache, election_day):
    from bs4 import BeautifulSoup
    if election_day != '2026-11-28':
        raise ValueError('Wrong date for the 2026 Victorian state election')
    ballot = json.loads(OUT.with_name('vic-candidates-2026.json').read_text())
    result = dict(source='Victorian Electoral Commission', index=RESULTS, election_day=election_day,
                  licence='CC BY 4.0 (https://vec.vic.gov.au/legal)', status='final',
                  fetched=date.today().isoformat(), sha256={})
    for kind, section, count, seats, path in [
            ('districts', 'District', 88, 1, 'results-by-district'),
            ('regions', 'Region', 8, 5, 'region-summary-page')]:
        url = f'{RESULTS}/{section.lower()}-election-page'
        raw, result['sha256'][kind] = fetch(url, cache)
        doc = BeautifulSoup(raw, 'html.parser')
        if f'Declared / Final {count} / {count} (100%)' not in ' '.join(doc.stripped_strings):
            raise ValueError(f'{url}: not all declarations are final')
        cards = doc.select('a.results-tablet-card[data-area-name]')
        if len(cards) != count:
            raise ValueError(f'{url}: expected {count} declarations')
        output = {}
        for card in cards:
            area = card['data-area-name']
            name = area.removesuffix(' ' + section)
            seat_url = VEC + card['href']
            if (name not in ballot[kind] or name in output or
                    seat_url != f'{url}/{path}/{area.replace(" ", "-")}-results'):
                raise ValueError(f'Unrecognised or duplicate seat: {area} {seat_url}')
            declared = [tuple(n.get_text(strip=True).rsplit(', ', 1)) for n in card.select('.results-area__elected-name')]
            if len(declared) != seats or len(set(declared)) != seats:
                raise ValueError(f'{area}: incomplete elected list')
            for candidate, affiliation in declared:
                if sum(c['name'] == candidate and c['party'] == NOMINATED_PARTY.get(affiliation, None) for c in ballot[kind][name]) != 1:
                    raise ValueError(f'{area}: ballot mismatch for {candidate}')
            raw, result['sha256'][area] = fetch(seat_url, cache)
            seat = BeautifulSoup(raw, 'html.parser')
            title = 'Elected member' if seats == 1 else 'Elected members'
            header = next((h.parent for h in seat.select('h2') if h.get_text(strip=True) == title), None)
            if not header:
                raise ValueError(f'{area}: missing elected list')
            elected = [re.sub(r'^\d(?:st|nd|rd|th) elected:\s+', '', n.get_text(strip=True)) for n in header.select('b')]
            parties = [n.get_text(strip=True) for n in header.select('em')]
            if list(zip(elected, parties, strict=True)) != declared:
                raise ValueError(f'{area}: elected list disagrees with index')
            if seats == 1:
                output[name] = {'general': dict(date=election_day, url=seat_url, elected=elected[0],
                                                party=parties[0], **distribution(seat, declared[0], name))}
            else:
                output[name] = dict(url=seat_url, members=[dict(name=n, party=p) for n, p in declared])
        result[kind] = output
    return result


def main():
    global OFFLINE
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', default=str(Path(__file__).parents[1] / 'portal' / 'private' / 'vec-results'))
    ap.add_argument('--year', type=int, choices=[2022, 2026], default=2022)
    ap.add_argument('--election-day')
    ap.add_argument('--out', type=Path)
    ap.add_argument('--offline', action='store_true', help='read held HTML only; fail on a cache miss')
    args = ap.parse_args()
    OFFLINE = args.offline
    election_day = args.election_day or ('2022-11-26' if args.year == 2022 else '2026-11-28')
    if date.fromisoformat(election_day).year != args.year:
        ap.error('--election-day must be in --year')
    index_url = VEC + f'/results/state-election-results/{args.year}-state-election-results'
    out = args.out or OUT.with_name(f'vic-results-{args.year}.json')
    cache = Path(args.cache)
    cache.mkdir(parents=True, exist_ok=True)
    if args.year == 2026:
        results = declarations_2026(cache, election_day)
        tmp = out.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(results, indent=1, ensure_ascii=False) + "\n")
        tmp.replace(out)
        print(f"88 districts and 8 regions -> {out}")
        return
    index, index_hash = fetch(index_url, cache)
    paths = sorted(set(re.findall(r'href="(/results/state-election-results/' + str(args.year) + r'-state-election-results/results-by-district/[a-z0-9-]+-district-results)"', index)))
    districts, hashes = {}, {'index': index_hash}
    for path in paths:
        page, digest = fetch(VEC + path, cache)
        name = html.unescape(re.search(r'<h1[^>]*>\s*(.*?) District results', page, re.S).group(1)).strip()
        districts[name] = {'general': {'date': election_day, 'url': VEC + path, **parse(page, path, cache)}}
        hashes[name] = digest
    for name, held, kind, path in SINCE_2022 if args.year == 2022 else []:
        page, digest = fetch(BY_ELECTIONS + path, cache)
        row = {'date': held, 'kind': kind, 'url': BY_ELECTIONS + path, **parse(page, path, cache)}
        if kind == 'supplementary':
            districts.setdefault(name, {})['general'] = {**row, 'kind': 'supplementary'}
        else:
            districts.setdefault(name, {})['since'] = row
        hashes[f'{name} {kind}'] = digest
    if len(districts) != 88:
        sys.exit(f'Expected 88 districts, found {len(districts)}')
    encoded = json.dumps({
        'source': 'Victorian Electoral Commission', 'index': index_url, 'by_elections': BY_ELECTIONS,
        'election_day': election_day, 'status': 'final',
        'licence': 'CC BY 4.0 (https://vec.vic.gov.au/legal)', 'fetched': date.today().isoformat(),
        'districts': dict(sorted(districts.items())), 'sha256': hashes,
    }, indent=1, ensure_ascii=False) + '\n'
    temporary = out.with_suffix('.json.tmp')
    temporary.write_text(encoded)
    temporary.replace(out)
    print(f'{len(districts)} districts -> {out}')


if __name__ == '__main__':
    main()
