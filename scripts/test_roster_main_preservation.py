"""No clean record may drift from the immutable main export.

The shipped roster also carries the changes a review accepted from a re-export (scripts/roster_accept.json); they are
validated and reverted (scripts/roster_accept.py) before the record-by-record comparison with main."""
import copy
import hashlib
import json
import unittest
from pathlib import Path

from scripts import audit_roster_changes as audit
from scripts import enrich_profile_jurisdictions as profiles
from scripts import roster_accept
from scripts.publish_grants_research import records
from scripts.reconcile_roster_profiles import plan

ROOT=Path(__file__).resolve().parents[1]


class MainPreservationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.main=json.loads((ROOT/'tests/fixtures/roster-export/main-66e75d74.json').read_text())['people']
        cls.installed=json.loads((profiles.PUBLIC/'parliamentarians.json').read_text())['people']
        cls.accept=roster_accept.load()
        cls.shipped=roster_accept.revert(cls.installed,cls.accept)
        cls.reference=profiles.pinned_reference()
        cls.reviewed=json.loads(profiles.REVIEWED.read_text())
        cls.old={p['name']:p for p in cls.main};cls.new={p['name']:p for p in cls.shipped}

    def test_every_changed_record_has_evidence_and_all_clean_records_are_exact_main(self):
        result=audit.audit(self.main,self.shipped,self.reference,self.reviewed)
        self.assertEqual(result['counts']['clean record changed'],0)
        self.assertEqual(result['counts'],{'witness split':16,'mix-up corrected':15,'witness-dominated':115,
                                         'spans parliaments':108,'alias normalisation':11,'print folded':103,
                                         'id folded':57,'twin folded':6,'clean record changed':0})
        changed={r['name'] for r in result['changes']}
        _,merged=audit.folds(self.main,self.shipped,self.reference)
        for name in self.old.keys()-changed-merged.keys():self.assertEqual(self.new[name],self.old[name],name)
        for name,row in merged.items():self.assertEqual(self.new[name],row,name)

    def test_the_installed_roster_is_main_plus_only_reviewed_accepted_changes(self):
        self.assertEqual(roster_accept.validate(self.accept,self.installed),[])
        result=audit.audit(self.main,self.installed,self.reference,self.reviewed,self.accept)
        self.assertEqual(result['counts']['clean record changed'],0)
        # 'export accepted' counts shipped records; a reviewed drop that is installed took its row, and its groups
        # with it (they are judged on the drop's reviewed row, and reverted with it).
        gone=roster_accept.installed_drops(self.accept,self.installed)
        self.assertEqual(set(gone),set(self.accept['drop'])-{p['name'] for p in self.installed})
        self.assertEqual(result['counts']['export accepted'],len(self.accept['records'].keys()-gone.keys()))
        self.assertEqual(result['accepted_new_rows'],len(self.accept['new']))
        # every accepted group is installed, and nothing else differs from the reverted roster
        for p in self.installed:
            for g in self.accept['records'].get(p['name'],[]):self.assertEqual(roster_accept.state(p,g),'applied',p['name'])
        names={p['name'] for p in self.shipped}
        self.assertEqual({p['name'] for p in self.installed}-names,set(self.accept['new']))

    def test_pending_counts_and_curated_identities_are_never_accepted(self):
        pending={p['name'] for p in self.shipped if p.get('speech_count_basis')}
        self.assertEqual(len(pending),16)
        self.assertFalse(pending&set(self.accept['records']))
        for p in self.installed:
            if p['name'] in pending:
                self.assertNotIn('speeches',p)
        # an accepted identity group never removes a value main's curation set
        for name,groups in self.accept['records'].items():
            for g in groups:
                for field,(was,now) in g['fields'].items():
                    if field in roster_accept.IDENTITY_FIELDS:self.assertIsNotNone(now,(name,field))

    def test_clean_sa_and_historical_state_records_keep_every_field(self):
        for name in ['Malinauskas','P.B. Malinauskas','V.A. Chapman','S.S. Marshall','A. Koutsantonis',
                     'Picton','C.J. Picton','K.J. Maher','R.I. Lucas','S.G. Wade','C.M. Scriven',
                     'Ros Spence','Fowles','Fregon','Settle',
                     'Cupper','Halse','Brayne','Greenwich','McGirr']:
            with self.subTest(name=name):self.assertEqual(self.new[name],self.old[name])

    def test_one_row_per_verified_person_id(self):
        # Portal audit F2 (12 Nov 2026): 118 rows shared 58 ids. Every print of a verified id is now one row, and
        # each surname print the 18 Oct review kept apart for want of evidence joined its person through the id.
        ids={}
        for p in self.installed:
            if p.get('pid'):ids.setdefault(p['pid'],[]).append(p['name'])
        self.assertEqual({pid:names for pid,names in ids.items() if len(names)>1},{})
        for stub,person in [('Macklin','Jenny Macklin'),('Hockey','Joe Hockey'),('Ripoll','Bernie Ripoll'),
                            ('Tollner','David Tollner'),('Mark Christopher Butler','Mark Butler'),
                            ('Katter Bob Jnr','Bob Katter'),('Kevin Drum','Damian Drum'),('Robert Baldwin','Bob Baldwin'),
                            ("Deb O'Neill","Deborah O'Neill"),('Deborah O’Neill',"Deborah O'Neill")]:
            with self.subTest(stub=stub):
                self.assertNotIn(stub,self.new)
                self.assertIn(stub,self.new[person]['prints'])
                self.assertEqual(self.new[person]['pid'],self.old[stub]['pid'])

    def test_all_seventeen_state_federal_committee_collisions_are_neutral(self):
        for name in ['Paterson','Roberts','Watt','Walsh','Pratt','Hanson','McBride','Gee','Kennedy',
                     'Green','Berry','Wells','Watts','Lim','T Smith','Bates','Perrett']:
            with self.subTest(name=name):
                p=self.new[name]
                for field in ['pid','full','party','parties','party_now','current']:self.assertNotIn(field,p)
                self.assertEqual(p['representation'],[])

    def test_shoebridge_consistent_career_preserves_main_exactly_without_enrichment(self):
        p=copy.deepcopy(self.old['Shoebridge'])
        self.assertEqual(profiles.repair([p],self.reference,self.reviewed),[])
        self.assertEqual(p,self.old['Shoebridge'])
        self.assertEqual(p['party'],'Greens')
        self.assertNotIn('full',p)
        self.assertEqual(p['representation'],[])
        # Jake, 16 Oct: the print is David Shoebridge. It folds into his row, with his id, seat and status.
        self.assertNotIn('Shoebridge',self.new)
        david=self.new['David Shoebridge']
        self.assertEqual(david['prints'],['Shoebridge'])
        self.assertEqual(david['speeches'],self.old['David Shoebridge']['speeches']+p['speeches'])
        for field in ['pid','current','party_now','representation']:
            self.assertEqual(david.get(field),self.old['David Shoebridge'].get(field),field)

    def test_reviewed_same_person_cannot_override_contradictions_or_witnesses(self):
        records=profiles.dated_records(self.reference,self.reviewed)
        p=copy.deepcopy(self.old['Shoebridge'])
        self.assertTrue(profiles.consistent_career(p,records,self.reference,self.reviewed))
        contrary=dict(name='Casey Shoebridge',identity='other',jurisdiction='federal',
                      chamber='senate',start='2022',end=None,party='Greens')
        for row,evidence,peers in [
            (p,[*records,contrary],()),
            (dict(p,party='Labor'),records,()),
            (dict(p,witness_rows=1),records,()),
            (dict(p,full='Casey Shoebridge'),records,()),
            (p,records,[dict(p,name='Casey Shoebridge')]),
            (dict(p,states=['federal'],chambers=['senate_committee']),records,()),
        ]:
            with self.subTest(row=row,evidence=contrary in evidence,peers=bool(peers)):
                self.assertEqual(profiles.consistent_career(row,evidence,self.reference,self.reviewed,peers),[])

    def test_only_shoebridge_gets_the_reviewed_same_person_exception(self):
        records=profiles.dated_records(self.reference,self.reviewed)
        names=[p['name'] for p in self.main if
               profiles.consistent_career(p,records,self.reference,self.reviewed)]
        self.assertEqual(names,['Shoebridge'])

    def test_shoebridge_party_restoration_does_not_change_kb_resources(self):
        before=copy.deepcopy(self.main)
        row=next(p for p in before if p['name']=='Shoebridge')
        row['recorded_parties']=[row.pop('party')]
        research=json.loads((profiles.PUBLIC/'research/mlci.json').read_text())
        self.assertEqual(list(records(research,{'people':before})),
                         list(records(research,{'people':self.main})))

    def test_folding_prints_changes_no_kb_resource(self):
        # Only surname prints without a recorded seat fold, so they retire or rewrite no roster-profile record. Rows
        # that shared a verified id are one person: the duplicate records of the folded spellings retire (the next
        # publish_grants_research run). The person keeps the release's public name, so no record moves or is added.
        research=json.loads((profiles.PUBLIC/'research/mlci.json').read_text())
        _,merged,by_id=audit._folds(self.main,self.shipped,self.reference)
        unfolded=[p for p in self.shipped if p['name'] not in merged]+[self.old[n] for n in merged]
        unfolded+=[self.old[stub] for p in self.shipped for stub in p.get('prints') or []]
        before={r['slug']:r for r in records(research,{'people':unfolded})}
        after={r['slug']:r for r in records(research,{'people':self.shipped})}
        title=lambda r:r['title'].removesuffix(' — recorded representation')
        retired=sorted(title(before[k]) for k in before.keys()-after.keys())
        added=sorted(title(after[k]) for k in after.keys()-before.keys())
        # D'Ambrosio's reviewed full name follows its spelling twin onto the
        # existing record. Its source, seat and identifier remain identical.
        changed=[k for k in before.keys()&after.keys() if before[k]!=after[k]]
        self.assertEqual(changed,['roster-profile-f10c3dd20768dbfa'])
        old_record=copy.deepcopy(before[changed[0]])
        old_record['texts']['t-body']['body'] += " The uniquely matched parliamentary name is Lily D'Ambrosio."
        old_record['extra']['metadata']['identity_name'] = "Lily D'Ambrosio"
        self.assertEqual(after[changed[0]],old_record)
        self.assertEqual(retired,sorted(["Yvette D'Ath",'Ken O’Dowd','Gavan O’Connor','Bert van Manen',
                                         'Kelly O’Dwyer','Brendan O’Connor', "D'Ambrosio", 'Hugh Mcdermott', 'Jodi Mckay']))
        self.assertTrue(set(retired)<=by_id | {"D'Ambrosio", 'Hugh Mcdermott', 'Jodi Mckay'})
        self.assertEqual(added,[])

    def test_transcript_counts_scopes_dates_and_verified_numeric_ids_are_unchanged(self):
        _,merged=audit.folds(self.main,self.shipped,self.reference)
        for name,p in self.old.items():
            if name not in self.new:continue  # a folded print: audited by test_every_changed_record...
            p=merged.get(name,p)
            q=self.new[name]
            for field in ['name','speeches','states','chambers','first','last','witness_rows','pid']:
                preserved = q.get('transcript', q) if field not in ('name','pid') else q
                self.assertEqual(p.get(field),preserved.get(field),(name,field))
            if q.get('separated_witnesses'):
                self.assertNotIn('speeches', q)
                self.assertEqual(q['transcript']['speeches'],p['speeches'])

    def test_missing_positive_evidence_and_undated_new_seat_do_not_change_clean_record(self):
        p=dict(name='Unknown',full='Alex Unknown',party='Labor',speeches=12,states=['sa'],
               chambers=['sa_ha'],first=2020,last=2021,representation=[dict(jurisdiction='sa',
               chamber='sa_ha',electorate='Old Seat',basis='Existing historical seat')])
        before=copy.deepcopy(p)
        self.assertEqual(profiles.repair([p],{},{}),[])
        self.assertEqual(p,before)
        ref=dict(people=[dict(person_id='one',name='Alex Unknown')],electorates=[dict(electorate_id='seat',
                 jurisdiction='sa',chamber='sa_ha',name='New Seat')],rosters=[dict(electorate_id='seat',
                 members=[dict(person_id='one',party='Liberal')])])
        self.assertEqual(profiles.repair([p],ref,{}),[])
        self.assertEqual(p,before)

    def test_committees_contradict_a_state_candidate_but_never_establish_it(self):
        p=dict(name='Smith',speeches=12,states=['sa','federal'],chambers=['sa_ha','senate_committee'],first=2020,last=2022)
        state=dict(name='Alex Smith',identity='state',jurisdiction='sa',chamber='sa_ha',start='2020-01-01',end='2022-12-31')
        federal=dict(state,name='Casey Smith',identity='federal',jurisdiction='federal',chamber='representatives')
        self.assertEqual(profiles.print_identity(p,[state,federal],{}),[])
        self.assertEqual(profiles.print_identity(p,[federal],{}),[])
        # A different era cannot contradict this dated state member.
        self.assertEqual(profiles.print_identity(p,[state,dict(federal,end='2019-12-31')],{}),[state])

    def test_audit_rejects_unrelated_field_changes_in_a_clean_record(self):
        p=self.old['Malinauskas'];q=dict(p,full='Invented Name')
        result=audit.audit([p],[q],self.reference,self.reviewed)
        self.assertEqual(result['counts']['clean record changed'],1)

    def test_a_bad_alias_cannot_hide_evidence_of_two_parliamentarians(self):
        p=dict(name='Smith',full='Sm Smith',party='Labor',speeches=12,states=['sa'],
               chambers=['sa_ha'],first=2020,last=2022,representation=[])
        ref=dict(people=[dict(person_id=i,name=n) for i,n in [('one','Alex Smith'),('two','Casey Smith')]],
                 electorates=[dict(electorate_id='seat',jurisdiction='sa',chamber='sa_ha',name='First Seat')],
                 terms=[dict(person_id=i,electorate_id='seat',start='2020-01-01',end='2022-12-31') for i in ['one','two']])
        profiles.repair([p],ref,{})
        self.assertNotIn('party',p)
        self.assertNotIn('full',p)

    def test_correct_sa_seat_profiles_remain_desired_and_are_never_retired(self):
        desired=[r for r in records(json.loads((profiles.PUBLIC/'research/mlci.json').read_text()),{'people':self.shipped})
                 if r['slug'].startswith('roster-profile-')]
        wanted={r['slug']:r for r in desired}
        # Public fields from the main source are the live derived profile facts.
        previous=[r for r in records(json.loads((profiles.PUBLIC/'research/mlci.json').read_text()),{'people':self.main})
                  if r['slug'].startswith('roster-profile-')]
        ops={op['slug']:op for op in plan(desired,previous)}
        for name,seat in [('L.W.K. Bignell','Mawson'),('S.J.R. Patterson','Morphett'),
                          ('J.A.W. Gardner','Morialta'),('D.K.B. Basham','Finniss')]:
            slug='roster-profile-'+hashlib.sha256(name.encode()).hexdigest()[:16]
            self.assertIn(slug,wanted)
            self.assertIn(seat,wanted[slug]['texts']['t-body']['body'])
            self.assertNotEqual(ops.get(slug,{}).get('action'),'retire')


if __name__=='__main__':unittest.main()
