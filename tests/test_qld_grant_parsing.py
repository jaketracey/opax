import unittest
from parli.ingest.grants import classify_grant_type, decode_qld_csv


class QueenslandGrantParsingTests(unittest.TestCase):
    def test_windows_1252_names_and_punctuation_survive(self):
        text = "Australian Vocal Ensemble - AVÉ,Strong Women Talking – Marigurim"
        self.assertEqual(decode_qld_csv(text.encode("cp1252")), text)
        self.assertEqual(decode_qld_csv(text.encode("utf-8-sig")), text)

    def test_one_year_or_less_is_not_a_multi_year_agreement(self):
        self.assertEqual(classify_grant_type({"duration": "1 year or less"}), "one_off")
        self.assertEqual(classify_grant_type({"duration": "Multi-year"}), "multi_year")
        self.assertEqual(classify_grant_type({"duration": "more than one year"}), "multi_year")
        self.assertEqual(classify_grant_type({"duration": "one-off"}), "one_off")
