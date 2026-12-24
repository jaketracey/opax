"""Regressions for contaminated member seats and parties, without a desktop DB."""
import copy
import json
import unittest

from scripts import enrich_profile_jurisdictions as profiles
from scripts import roster_identity as identity


def person(name, states, chambers, first=1998, last=2026, **extra):
    return dict(name=name, states=states, chambers=chambers, first=first, last=last,
                speeches=42, representation=[], **extra)


class PinnedServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reference = profiles.pinned_reference()
        cls.reviewed = json.loads(profiles.REVIEWED.read_text())

    def repair(self, rows):
        return profiles.repair(rows, self.reference, self.reviewed)

    def test_senate_and_abolished_division_states_are_codes(self):
        # members-electorates-010: 'QUEENSLAND' and a null state for Higgins, against 'NSW' elsewhere.
        rows = [person('Matthew Canavan', ['federal'], ['senate'], first=2014),
                person('Peter Costello', ['federal'], ['representatives'], last=2009),
                person('Kim Beazley', ['federal'], ['representatives'], last=2007)]
        members = [dict(full_name='Matthew Canavan', state='federal', chamber='senate', electorate='Queensland'),
                   dict(full_name='Peter Costello', state='federal', chamber='representatives', electorate='Higgins'),
                   dict(full_name='Kim Beazley', state='federal', chamber='representatives', electorate='Brand')]
        profiles.enrich(rows, members, [dict(name='Brand', state='WA')], self.reference, self.reviewed)
        self.assertEqual([r['representation'][0]['state'] for r in rows], ['QLD', 'VIC', 'WA'])
        self.assertEqual(rows[0]['representation'][0]['electorate'], 'Queensland')

    def test_a_division_name_two_divisions_held_gets_no_state_from_the_release(self):
        states = profiles.division_states(self.reference)
        self.assertEqual(states['higgins'], 'VIC')
        self.assertNotIn('fraser', states)  # ACT (abolished) and Victoria (current)

    def test_a_speech_label_becomes_the_party_only_inside_the_identitys_own_parliament(self):
        # state-datasets-001: a weak print merged across parliaments ('Hughes': SA and federal speeches) took
        # the federal namesake's 'Liberal' speech label as the SA identity's party.
        from unittest import mock
        own = [dict(name='Steve Hughes', jurisdiction='sa', chamber='sa_lc', electorate='South Australia',
                    start='2002-03-09', end=None, identity='sa:steve-hughes')]
        for states, expected in [(['sa', 'federal'], None), (['sa'], 'Liberal')]:
            with self.subTest(states=states):
                row = person('Hughes', states, ['sa_lc'], recorded_parties=['Liberal'])
                with mock.patch.object(profiles, 'change_reason', return_value=('spans parliaments', '')), \
                     mock.patch.object(profiles, 'witness_dominated', return_value=False), \
                     mock.patch.object(profiles, 'weak', return_value=True), \
                     mock.patch.object(profiles, 'print_identity', return_value=own):
                    profiles.repair([row], self.reference, self.reviewed)
                self.assertEqual(row.get('party'), expected)
                self.assertNotIn('recorded_parties', row)

    def test_bob_and_melissa_keep_their_own_seats_and_parties_through_the_real_join(self):
        rows = [person('Bob Horne', ['federal'], ['representatives'], last=2001, party='Labor'),
                person('Melissa Horne', ['vic'], ['vic_la'], first=2022)]
        # Exact name and chamber alone accepted the poisoned member's electorate.
        members = [dict(full_name='Bob Horne', state='federal', chamber='representatives',
                        electorate='Williamstown – Minister for Ports and Freight'),
                   dict(full_name='Melissa Horne', state='vic', chamber='vic_la', electorate='Williamstown')]
        profiles.enrich(rows, members, [], self.reference, self.reviewed)
        bob, melissa = rows
        self.assertEqual([(r['electorate'], r['jurisdiction'], r['chamber']) for r in bob['representation']],
                         [('Paterson', 'federal', 'representatives')])
        self.assertEqual(bob['representation'][0]['state'], 'NSW')
        self.assertEqual(melissa['representation'][0]['electorate'], 'Williamstown')
        self.assertEqual(melissa['party'], 'Labor')
        self.assertNotIn('pid', bob)
        self.assertNotIn('current', bob)
        self.assertNotIn('Minister', json.dumps(bob))

    def test_mark_has_dated_careers_and_never_a_nsw_labor_affiliation(self):
        mark = person('Mark Latham', ['nsw', 'federal'], ['nsw_lc', 'representatives'], party='Labor')
        profiles.enrich([mark], [dict(full_name='Mark Latham', state='nsw', chamber='nsw_lc',
                                     electorate='Werriwa')], [], self.reference, self.reviewed)
        self.assertEqual(mark['party'], 'Independent')
        self.assertEqual(mark['party_now'], 'Independent')
        self.assertEqual(mark['parties'], ['Independent', 'One Nation'])
        self.assertEqual({(r['jurisdiction'], r['chamber'], r['electorate']) for r in mark['representation']},
                         {('nsw', 'nsw_lc', 'New South Wales'), ('federal', 'representatives', 'Werriwa')})
        self.assertEqual([(r['party'], r['start'], r['end']) for r in mark['affiliations'] if r['jurisdiction']=='federal'],
                         [('Labor', '1994-01-29', '2005-01-21')])
        self.assertEqual({r['party'] for r in mark['affiliations'] if r['jurisdiction']=='nsw'},
                         {'One Nation', 'Independent'})

    def test_no_future_party_or_other_chamber_is_inferred_from_dated_evidence(self):
        mark = person('Mark Latham', ['nsw'], ['nsw_lc'], 2019, 2022, party='Labor')
        self.repair([mark])
        self.assertEqual(mark['party'], 'One Nation')
        self.assertNotIn('party_now', mark)
        self.assertTrue(all(r['jurisdiction']=='nsw' for r in mark['affiliations']))
        early = person('Mark Latham', ['federal'], ['representatives'], 1998, 2004, party='Labor')
        self.repair([early])
        self.assertEqual(early['party'], 'Labor')
        self.assertNotIn('affiliations', early)

    def test_same_surname_seats_are_corrected_even_when_the_seat_looks_federal(self):
        rows = [person('David Kemp', ['federal'], ['representatives'], last=2004),
                person('Michael Lee', ['federal'], ['representatives'], last=2001)]
        for p, seat in zip(rows, ['Oxley', 'Parramatta']):
            p['representation'] = [dict(jurisdiction='federal', chamber='representatives', electorate=seat, state='NSW')]
        self.repair(rows)
        self.assertEqual([p['representation'][0]['electorate'] for p in rows], ['Goldstein', 'Dobell'])

    def test_chamber_changes_preserve_both_dated_terms_and_lead_with_the_latest(self):
        vol = person('Lynda Voltz', ['nsw'], ['nsw_lc', 'nsw_la'], 2015, 2026)
        vol['representation'] = [dict(jurisdiction='nsw', chamber='nsw_lc', electorate='Auburn', state='NSW')]
        self.repair([vol])
        self.assertEqual([(r['chamber'], r['electorate']) for r in vol['representation']],
                         [('nsw_la', 'Auburn'), ('nsw_lc', 'New South Wales')])
        self.assertEqual(vol['affiliations'][0]['end'], '2019-02-28')

    def test_old_seat_and_portfolio_labels_do_not_make_duplicate_or_imaginary_seats(self):
        ros = person('Ros Spence', ['vic'], ['vic_la'], 2023, 2026)
        ros['representation'] = [dict(jurisdiction='vic', chamber='vic_la', electorate=s, state='VIC')
                                 for s in ['Kalkallo', 'Yuroke']]
        stitt = person('Ingrid Stitt', ['vic'], ['vic_lc'], 2024, 2026)
        stitt['representation'] = [dict(jurisdiction='vic', chamber='vic_lc', state='VIC',
                                       electorate='Western Metropolitan – Minister for Mental Health')]
        self.repair([ros, stitt])
        self.assertEqual([r['electorate'] for r in ros['representation']], ['Kalkallo', 'Yuroke'])
        self.assertEqual([r['electorate'] for r in stitt['representation']], ['Western Metropolitan'])

    def test_pinned_repair_is_idempotent_and_the_whole_shipped_roster_passes(self):
        shipped = json.loads((profiles.PUBLIC/'parliamentarians.json').read_text())
        rows, exported = shipped['people'], shipped['meta']['generated']
        self.assertEqual(profiles.repair(copy.deepcopy(rows), self.reference, self.reviewed, exported=exported), [])
        reference, evidence = profiles.as_exported(self.reference, self.reviewed, exported)
        records = profiles.dated_records(reference, self.reviewed, evidence)
        for p in rows:
            if identity.weak(p['name']) and len(p.get('states',[]))>1:
                own = profiles.print_identity(p, records, reference)
                if not own and not profiles.consistent_career(p, records, reference, self.reviewed):
                    for field in ('pid', 'full', 'party', 'parties', 'current', 'party_now'):
                        self.assertNotIn(field, p, p['name'])
                    self.assertFalse(p.get('representation'), p['name'])

    def test_a_parliament_elected_after_the_export_does_not_read_its_surnames(self):
        # Megan Read (Ripon) was elected on 28 November 2026: an export of 23 November counts only Tim Read's speeches.
        def reads(day):
            reference, evidence = profiles.as_exported(self.reference, self.reviewed, day)
            return {(r['name'], r['jurisdiction']) for r in profiles.dated_records(reference, self.reviewed, evidence)
                    if r['name'].split()[-1] == 'Read' and r['chamber'] == 'vic_la'}
        self.assertEqual(reads('2026-11-23'), {('Tim Read', 'vic')})
        self.assertEqual(reads('2026-11-28'), {('Tim Read', 'vic'), ('Megan Read', 'vic')})
        # Only that parliament's own lists wait: every other chamber's evidence is the same on both days.
        def others(day):
            reference, evidence = profiles.as_exported(self.reference, self.reviewed, day)
            return [r for r in profiles.dated_records(reference, self.reviewed, evidence) if r['jurisdiction'] != 'vic']
        self.assertEqual(others('2026-11-23'), others('2026-11-28'))
        # A list is one observation however many files carry it.
        records = profiles.dated_records(self.reference, self.reviewed)
        lists = [(r['name'], r['chamber'], r['as_of']) for r in records if r.get('as_of') and r['jurisdiction'] == 'vic']
        self.assertEqual(len(lists), len(set(lists)))

    def test_legitimate_spelling_changes_and_seat_moves_keep_their_records(self):
        rows = json.loads((profiles.PUBLIC/'parliamentarians.json').read_text())['people']
        people = {p['name']: p for p in rows}
        for name, seat in [('Chris Hayes', 'Fowler'), ('Mal Brough', 'Fisher'), ('Steve Georganas', 'Adelaide')]:
            with self.subTest(name=name):
                p = people[name]
                self.assertIn(seat, [r['electorate'] for r in p['representation']])
                # Stable catalog identities now join source spellings. Multiple
                # dated seats/terms survive that consolidation without ambiguity.
                own = profiles.matching_records(p, profiles.dated_records(self.reference, self.reviewed), self.reviewed)
                self.assertGreater(len({(r['electorate'], r['start'], r.get('end')) for r in own}), 1)
                self.assertEqual(profiles.ambiguous_scopes(own), set())

    def test_explicit_catalog_aliases_corroborate_a_preferred_name(self):
        ref = dict(people=[dict(person_id='person_example', name='Bill Example', aliases=['William George Example'])],
                   electorates=[dict(electorate_id='seat_example', name='Fixtureton', jurisdiction='federal',
                                     chamber='representatives', state_code='vic')],
                   sources=[], rosters=[], terms=[dict(person_id='person_example', electorate_id='seat_example',
                       start='2000-01-01', end='2010-01-01', party_periods=[dict(start='2000-01-01',
                       end='2010-01-01', party='Example Party')])])
        records = profiles.dated_records(ref, {}, state_evidence={})
        row = person('Example', ['federal'], ['representatives'], first=2001, last=2009, full='Bill Example')
        peer = person('William Example', ['federal'], ['representatives'], first=2001, last=2009)
        self.assertTrue(profiles.print_identity(row, records, ref, [peer]))
        retired_witness = dict(row, last=2012, witness_rows=1)
        self.assertEqual(profiles.print_identity(retired_witness, records, ref, [peer]), [])
        records[0]['aliases'] = []
        self.assertEqual(profiles.print_identity(row, records, ref, [peer]), [])

    def test_a_legal_middle_name_is_not_another_members_given_name_alias(self):
        record = dict(name='Tony Example', aliases=['Anthony David Example'])
        self.assertTrue(profiles.record_agrees('Anthony Example', record))
        self.assertFalse(profiles.record_agrees('David Example', record))


class GeneralGuardTests(unittest.TestCase):
    def state_case(self,name,states,chambers,speeches,witnesses,wrong_name,wrong_party,first=2020):
        row=person(name,states,chambers,first,2026,full=wrong_name,party=wrong_party,witness_rows=witnesses)
        row['speeches']=speeches
        profiles.repair([row],profiles.pinned_reference(),json.loads(profiles.REVIEWED.read_text()))
        return row

    def test_hanson_contains_jeremy_and_pauline_and_stays_neutral(self):
        p=self.state_case('Hanson',['act','federal'],['act_la','senate_committee','joint_committee'],256,28,'Pauline Hanson','One Nation',2024)
        self.assertNotIn('full',p)
        self.assertNotIn('party',p)

    def test_mcbride_contains_nick_and_emma_and_stays_neutral(self):
        p=self.state_case('McBride',['sa','federal'],['sa_ha','senate_committee','house_committee'],216,83,'Emma McBride','Labor')
        self.assertNotIn('full',p)
        self.assertNotIn('party',p)

    def test_gee_contains_jon_and_andrew_and_stays_neutral(self):
        p=self.state_case('Gee',['sa','federal'],['sa_ha','joint_committee'],76,0,'Andrew Gee','Independent')
        self.assertNotIn('full',p)
        self.assertNotIn('party',p)

    def test_kennedy_contains_john_and_simon_and_stays_neutral(self):
        p=self.state_case('Kennedy',['vic','federal'],['vic_la','house_committee','senate_committee'],331,44,'Simon Kennedy','Liberal',2019)
        self.assertNotIn('full',p)
        self.assertNotIn('party',p)

    def test_ng_without_own_nsw_evidence_stays_neutral(self):
        p=self.state_case('Ng',['nsw','federal'],['nsw_la','nsw_lc','house_committee','joint_committee','senate_committee'],199,66,'Gabriel Ng','Labor',2025)
        for k in ['full','party','identity_evidence','affiliations']:self.assertNotIn(k,p)

    def test_le_federal_service_cannot_cover_nsw_assembly_speeches(self):
        p=self.state_case('Le',['nsw','federal'],['nsw_la','representatives','house_committee','joint_committee'],56,2,'Dai Le','Independent',2022)
        for k in ['full','party','identity_evidence','affiliations']:self.assertNotIn(k,p)

    def test_every_non_committee_parliament_needs_evidence_not_just_one(self):
        row=person('Smith',['vic','sa','federal'],['vic_la','sa_ha','joint_committee'],2020,2022)
        record=dict(name='Alex Smith',identity='one',jurisdiction='vic',chamber='vic_la',electorate='First Seat',start='2020-01-01',end='2022-12-31')
        self.assertEqual(profiles.print_identity(row,[record],{}),[])
        row=person('Smith',['vic','federal'],['vic_la','joint_committee'],2020,2022)
        federal=dict(record,jurisdiction='federal',chamber='representatives')
        self.assertEqual(profiles.print_identity(row,[federal],{}),[])
        row=person('Smith',['federal'],['house_committee'],2020,2022)
        self.assertEqual(profiles.print_identity(row,[federal],{}),[])

    def test_federal_committee_namesake_can_refuse_but_never_supply_an_identity(self):
        row=person('Cox',['federal'],['representatives','senate_committee'],2000,2024,full='David Cox',party='Labor')
        reference=profiles.pinned_reference()
        self.assertEqual(profiles.print_identity(row,profiles.dated_records(reference,{}),reference),[])
        profiles.repair([row],reference,{})
        self.assertNotIn('full',row)
        self.assertNotIn('party',row)

    def test_only_more_than_half_witnesses_permits_neutralising_a_clean_record(self):
        for witnesses in [49,50,51,99]:
            row=person('Unknown',['sa'],['sa_ha'],2020,2022,full='Alex Unknown',party='Labor',witness_rows=witnesses)
            row['speeches']=100
            before=copy.deepcopy(row)
            with self.subTest(witnesses=witnesses):
                self.assertEqual(profiles.witness_dominated(row),witnesses>50)
                profiles.repair([row],{}, {})
                if witnesses<=50:self.assertEqual(row,before)
                else:
                    self.assertNotIn('full',row)
                    self.assertNotIn('party',row)
                self.assertEqual(row['speeches'],100)
                self.assertEqual(row['witness_rows'],witnesses)

    def test_anderson_and_bishop_and_all_witness_dominated_rows_have_no_mp_identity(self):
        for name,total,witnesses,full in [('Anderson',450,449,'John Anderson'),('Bishop',33,32,'Julie Bishop')]:
            row=person(name,['federal'],['representatives','senate_committee'],2004,2026,full=full,party='Liberal',witness_rows=witnesses)
            row['speeches']=total
            profiles.repair([row],profiles.pinned_reference(),json.loads(profiles.REVIEWED.read_text()))
            for field in ['pid','full','party','parties','identity_evidence','identity_basis','affiliations']:
                self.assertNotIn(field,row,name)
        people=json.loads((profiles.PUBLIC/'parliamentarians.json').read_text())['people']
        for p in people:
            if profiles.witness_dominated(p):
                for field in ['pid','full','party','parties','identity_evidence','affiliations']:
                    self.assertNotIn(field,p,p['name'])

    def test_verified_committee_speaker_pid_is_preserved_without_inferring_a_candidate(self):
        row=person('Ruston',['federal'],['senate_committee'],2025,2026,full='Anne Ruston',party='Liberal',pid='10781')
        self.assertEqual(profiles.print_identity(row,profiles.dated_records(profiles.pinned_reference(),{}),profiles.pinned_reference()),[])
        profiles.repair([row],profiles.pinned_reference(),{})
        self.assertEqual((row['pid'],row['full']),('10781','Anne Ruston'))

    def test_apostrophe_variants_share_the_dated_nationals_affiliation(self):
        people={p['name']:p for p in json.loads((profiles.PUBLIC/'parliamentarians.json').read_text())['people']}
        canonical=people['D O’Brien']
        self.assertNotIn("D O'Brien",people)
        self.assertIn("D O'Brien",canonical['prints'])
        for name in ["D O'Brien",'D O’Brien']:
            owners=[p for p in people.values() if p['name']==name or name in p.get('prints',[])]
            self.assertEqual(len(owners),1,name)
            self.assertIs(owners[0],canonical)
            self.assertEqual(owners[0]['party'],'Nationals')

    def test_one_dated_candidate_keeps_identity_but_a_second_candidate_refuses_it(self):
        row=person('Smith',['vic','federal'],['vic_la','senate_committee'],2020,2022,
                   full='Alex Smith',party='Labor',witness_rows=1)
        records=[dict(name='Alex Smith',identity='one',jurisdiction='vic',chamber='vic_la',
                      electorate='First Seat',start='2020-01-01',end='2022-12-31',party='Labor')]
        self.assertEqual(profiles.print_identity(row,records,{}),records)
        identity.guard_print(row,resolved=True)
        self.assertEqual(row['full'],'Alex Smith')
        second=dict(records[0],name='Casey Smith',identity='two')
        self.assertEqual(profiles.print_identity(row,records+[second],{}),[])
        identity.guard_print(row)
        self.assertNotIn('full',row)
        self.assertNotIn('party',row)

    def test_sa_two_house_initials_preserve_main_except_the_evidenced_lensink_portfolio(self):
        rows=json.loads((profiles.PUBLIC/'parliamentarians.json').read_text())['people']
        people={p['name']:p for p in rows}
        for name,full,party in [('K.J. Maher','Kyam Maher','Labor'),('R.I. Lucas','Rob Lucas','Liberal'),
            ('S.G. Wade','Stephen Wade','Liberal'),('C.M. Scriven','Clare Scriven','Labor'),
            ('J.M.A. Lensink','Michelle Lensink','Liberal')]:
            with self.subTest(name=name):
                p=people[name]
                self.assertFalse(identity.mixed_print(p))
                self.assertEqual(p['party'],party)
                if name=='J.M.A. Lensink':self.assertEqual(p['full'],full)
                else:self.assertNotIn('full',p)
        self.assertEqual(people['J.M.A. Lensink']['representation'][0]['electorate'],'South Australia')

    def test_dated_election_aliases_preserve_verified_federal_nicknames(self):
        people={p['name']:p for p in json.loads((profiles.PUBLIC/'parliamentarians.json').read_text())['people']}
        # These stubs fold into the full-name row holding their verified id (scripts/roster_fold.py fold_ids).
        people.update({s:p for p in list(people.values()) for s in p.get('prints') or [] if s not in people})
        for name,pid in [('Macklin','10409'),('Hockey','10306'),('Ripoll','10542')]:
            self.assertEqual(people[name]['pid'],pid)
            self.assertTrue(people[name].get('full') or len(people[name]['name'].split())>1)

    def test_bad_stub_aliases_never_become_given_names(self):
        from parli.ingest.link_speakers import normalize_state_speaker_name
        self.assertEqual(normalize_state_speaker_name('By STALEY','vic'),'Staley')
        self.assertEqual(normalize_state_speaker_name('SM FENTIMAN','qld'),'SM Fentiman')
        self.assertEqual(normalize_state_speaker_name('GJ BUTCHER','qld'),'GJ Butcher')
        self.assertEqual(normalize_state_speaker_name('KY CHAN','nsw'),'Ky Chan')
        self.assertEqual(normalize_state_speaker_name('JO CLAY','act'),'Jo Clay')
        self.assertEqual(normalize_state_speaker_name('DI FARMER','qld'),'Di Farmer')
        for alias in ['By Staley','Sm Fentiman','Gj Butcher','Lm Enoch','Ml Furner','D.K.B. Basham','LEO McLEAY']:
            self.assertFalse(identity.usable_alias(alias),alias)
        self.assertEqual(identity.alias_name('LEO McLEAY'),'Leo McLeay')
        self.assertTrue(identity.usable_alias('Leo McLeay'))
        people={p['name']:p for p in json.loads((profiles.PUBLIC/'parliamentarians.json').read_text())['people']}
        for name,full in [('Staley','Louise Staley'),('Fentiman','Shannon Fentiman'),('Butcher','Glenn Butcher'),
            ('Enoch','Leeanne Enoch'),('Linard','Leanne Linard'),('Furner','Mark Furner'),
            ('Stoker','Amanda Stoker'),('Weir','Pat Weir'),('Basham','David Basham')]:
            self.assertEqual(people[name].get('full'),full,name)

    def test_new_full_name_print_can_contradict_an_older_roster_snapshot(self):
        row=person('Tudehope',['nsw'],['nsw_la','nsw_lc'],2025,2026,full='Monica Tudehope',party='Liberal')
        monica=person('Monica Tudehope',['nsw'],['nsw_la'],2025,2026)
        profiles.repair([row,monica],profiles.pinned_reference(),json.loads(profiles.REVIEWED.read_text()))
        self.assertNotIn('full',row)
        self.assertNotIn('party',row)

    def test_duplicate_member_stubs_do_not_duplicate_dated_service_seats(self):
        vol=person('Lynda Voltz',['nsw'],['nsw_lc','nsw_la'],2015,2026)
        member=dict(full_name='Lynda Voltz',state='nsw',chamber='nsw_la',electorate='Auburn')
        profiles.enrich([vol],[member,dict(member)],[],profiles.pinned_reference(),json.loads(profiles.REVIEWED.read_text()))
        self.assertEqual([(r['chamber'],r['electorate']) for r in vol['representation']],
                         [('nsw_la','Auburn'),('nsw_lc','New South Wales')])

    def test_mixed_print_keeps_transcript_scopes_counts_and_labels_without_a_person_join(self):
        for states, chambers, witness in [(['vic', 'federal'], ['vic_la', 'representatives'], 0),
                                          (['federal'], ['representatives', 'house_committee'], 2)]:
            with self.subTest(states=states, witness=witness):
                row = person('Horne', states, chambers, full='Melissa Horne', party='Labor',
                             parties=['Labor', 'Independent'], pid='wrong', current=True, witness_rows=witness)
                profiles.enrich([row], [dict(full_name='Horne', state=states[0], chamber=chambers[0], electorate='wrong')], [])
                self.assertEqual(row['speeches'], 42)
                self.assertEqual(row['states'], states)
                self.assertEqual(row['chambers'], chambers)
                self.assertEqual(row['recorded_parties'], ['Labor', 'Independent'])
                self.assertEqual(row['representation'], [])
                for field in ('full', 'pid', 'current', 'party', 'parties'):
                    self.assertNotIn(field, row)

    def test_state_fallback_needs_the_own_name_jurisdiction_chamber_and_dated_print(self):
        melissa = dict(name='Melissa Horne', state='vic', chamber='vic_la', start='2018-11-24', end=None)
        bob = person('Bob Horne', ['federal'], ['representatives'], last=2001)
        self.assertFalse(identity.state_member_matches(bob, melissa))
        horn = person('Horne', ['vic'], ['vic_la'], 2020, 2022)
        self.assertTrue(identity.state_member_matches(horn, melissa))
        self.assertTrue(identity.state_member_matches(horn, dict(melissa, start=None)))
        self.assertFalse(identity.state_member_matches(horn, dict(melissa, start='2023-01-01')))
        self.assertFalse(identity.state_member_matches(horn, dict(melissa, chamber='vic_lc')))

    def test_two_full_names_or_undated_records_cannot_supply_a_surname_join(self):
        row = person('Alex Smith', ['federal'], ['representatives'], 2020, 2022)
        rec = dict(name='Alex Smith', identity='one', jurisdiction='federal', chamber='representatives',
                   electorate='First Seat', start='2020-01-01', end='2022-01-01')
        self.assertEqual(profiles.matching_records(row, [rec, dict(rec, identity='two')], {}), [])
        self.assertEqual(profiles.matching_records(dict(row, name='Smith'), [rec], {}), [])
        self.assertEqual(profiles.matching_records(row, [dict(rec, start='2023-01-01')], {}), [])
        self.assertEqual(profiles.matching_records(row, [dict(rec, jurisdiction='vic')], {}), [])
        ref = dict(people=[dict(person_id='one', name='Alex Smith')], electorates=[dict(electorate_id='seat',
                   name='First Seat', jurisdiction='federal', chamber='representatives')],
                   terms=[dict(person_id='one', electorate_id='seat', start=None, end=None)])
        self.assertEqual(profiles.dated_records(ref, {}, state_evidence={}), [])

    def test_legacy_member_roster_is_not_an_independent_dated_authority(self):
        ref = dict(people=[dict(person_id='one', name='Alex Smith')], electorates=[dict(electorate_id='seat',
                   name='First Seat', jurisdiction='federal', chamber='representatives')],
                   sources=[dict(source_id='legacy', label='OPAX existing parliamentary person identifiers')],
                   rosters=[dict(as_of='2026-09-09', priority=100, electorate_id='seat',
                                 members=[dict(person_id='one', party='Labor')], sources=['legacy'])])
        self.assertEqual(profiles.dated_records(ref, {}, state_evidence={}), [])

    def test_same_full_name_in_overlapping_terms_is_not_one_person(self):
        row = person('Alex Smith', ['federal'], ['representatives'], 2020, 2022)
        row['representation'] = [dict(jurisdiction='federal', chamber='representatives', electorate='First Seat')]
        ref = dict(people=[dict(person_id=p, name='Alex Smith') for p in ('one', 'two')],
                   electorates=[dict(electorate_id='seat', name='First Seat', jurisdiction='federal', chamber='representatives')],
                   terms=[dict(person_id=p, electorate_id='seat', start='2020-01-01', end='2022-12-31') for p in ('one', 'two')])
        profiles.repair([row], ref, {})
        self.assertEqual(row['representation'], [])


if __name__ == '__main__':
    unittest.main()
