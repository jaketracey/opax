"""Recipient display names never keep a str.title() possessive (search-hubs-011)."""
from collections import Counter
import sqlite3
import unittest

from parli.ingest.grant_recipients import DonorIndex, display_name


class DonorLinkTests(unittest.TestCase):
    def setUp(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("""
            CREATE TABLE ext_donor_entities (entity_id, canonical_name, kind, abn, total_amount);
            CREATE TABLE ext_donor_aliases (alias_raw, entity_id);
            INSERT INTO ext_donor_entities VALUES
                ('tech', 'Queensland University of Technology', 'company', '83 791 724 622', 0),
                ('trust', 'Northern Harbour Foundation', 'company', NULL, 0);
            INSERT INTO ext_donor_aliases VALUES
                ('Coastal Research Services Pty Ltd', 'tech'),
                ('Shared Campus Foundation', 'tech'),
                ('Shared Campus Foundation', 'trust');
        """)
        self.index = DonorIndex(db)

    def test_conflicting_abn_vetoes_exact_and_suffix_matches(self):
        for name, method in [('Queensland University of Technology', 'name_exact'),
                             ('Coastal Research Services', 'name_rule')]:
            self.assertEqual(self.index.by_name([name], None), ('tech', method, name))
            self.assertIsNone(self.index.by_name([name], '63942912684'))
        self.assertEqual(self.index.by_abn_unique('83791724622'), 'tech')

    def test_skip_conflict_without_breaking_unique_or_ambiguous_names(self):
        spellings = ['Queensland University of Technology', 'Northern Harbour Foundation']
        self.assertEqual(self.index.by_name(spellings, '63942912684'), ('trust', 'name_exact', spellings[1]))
        self.assertIsNone(self.index.by_name(['Shared Campus Foundation'], '63942912684'))


class DisplayNameTests(unittest.TestCase):
    def test_a_correct_spelling_beats_the_titlecased_possessive(self):
        self.assertEqual(display_name(Counter({"St Paul'S Lutheran Child Care Centre Nundah": 5,
                                               "St Paul's Lutheran Child Care Centre Nundah": 1}),
                                      "ST PAUL'S LUTHERAN CHILD CARE CENTRE NUNDAH"),
                         "St Paul's Lutheran Child Care Centre Nundah")

    def test_the_only_spelling_has_its_possessive_lowercased(self):
        self.assertEqual(display_name(Counter({"Kate'S Place Kindergarten": 3}), None), "Kate's Place Kindergarten")
        self.assertEqual(display_name(Counter({"Children’S Educare Centre Pty Ltd": 2}), "CHILDRENS EDUCARE CENTRE PTY LTD"),
                         "Children’s Educare Centre Pty Ltd")

    def test_other_capitals_after_an_apostrophe_are_untouched(self):
        self.assertEqual(display_name(Counter({"O'Sullivan Family Trust": 1}), None), "O'Sullivan Family Trust")
        self.assertEqual(display_name(Counter({"D'Arcy Street Kindergarten": 1}), None), "D'Arcy Street Kindergarten")


if __name__ == "__main__":
    unittest.main()
