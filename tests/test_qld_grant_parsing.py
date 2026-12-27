import io
import unittest
from contextlib import redirect_stdout
from unittest.mock import Mock, patch

from parli.ingest.grants import classify_grant_type, decode_qld_csv, fetch_qld_expenditure


class QueenslandGrantParsingTests(unittest.TestCase):
    @staticmethod
    def fetch(content):
        response = Mock(content=content)
        output = io.StringIO()
        with patch('parli.ingest.grants.SESSION.get', return_value=response) as get:
            with redirect_stdout(output):
                rows = fetch_qld_expenditure('2024-25', 'https://www.data.qld.gov.au/example.csv')
        get.assert_called_once_with('https://www.data.qld.gov.au/example.csv', timeout=120)
        return rows, output.getvalue()

    @staticmethod
    def csv(names):
        return ('Legal entity name,Financial year expenditure,Funding agreement duration\n'
                + ''.join(f'{name},1000,1 year\n' for name in names))

    def test_overflowed_date_is_unavailable_but_the_expenditure_remains(self):
        rows, _ = self.fetch(b"Legal entity name,Financial year expenditure,Funding agreement start,Funding agreement end\n"
                             b"Example,445000,#################,30/06/2024\n")
        self.assertEqual(rows[0]["amount"], 445000)
        self.assertIsNone(rows[0]["start_date"])
        self.assertEqual(rows[0]["end_date"], "2024-06-30")

    def test_windows_1252_names_and_punctuation_survive(self):
        text = "Australian Vocal Ensemble - AVÉ,Strong Women Talking – Marigurim"
        self.assertEqual(decode_qld_csv(text.encode("cp1252")), text)
        self.assertEqual(decode_qld_csv(text.encode("utf-8-sig")), text)

    def test_fetch_preserves_both_supported_encodings_and_recipient_identity(self):
        names = ['Australian Vocal Ensemble - AVÉ', 'Strong Women Talking – Marigurim']
        for encoding in ('cp1252', 'utf-8', 'utf-8-sig'):
            with self.subTest(encoding=encoding):
                rows, output = self.fetch(self.csv(names).encode(encoding))
                self.assertEqual([row['recipient'] for row in rows], names)
                self.assertTrue(all(row['grant_type'] == 'one_off' for row in rows))
                self.assertNotIn('\ufffd', str(rows))
                self.assertNotIn('Skipping', output)

    def test_fetch_skips_entire_resource_with_undefined_cp1252_byte(self):
        content = self.csv(['Valid first recipient']).encode() + b'Bad \x81 recipient,1000,1 year\n'
        rows, output = self.fetch(content)
        self.assertEqual(rows, [])
        self.assertIn('neither valid UTF-8 nor Windows-1252', output)
        self.assertIn('no grant rows parsed', output)

    def test_fetch_skips_mixed_encoding_without_mojibake_or_partial_rows(self):
        content = self.csv(['Café recipient']).encode('utf-8') + b'Stray \x96 punctuation,1000,1 year\n'
        rows, output = self.fetch(content)
        self.assertEqual(rows, [])
        self.assertIn('Mixed or ambiguous UTF-8/Windows-1252 encoding', output)
        self.assertIn('no grant rows parsed', output)
        self.assertNotIn('\ufffd', output)

    def test_utf8_bom_with_malformed_bytes_cannot_fall_back_to_cp1252(self):
        rows, output = self.fetch(self.csv(['Valid first recipient']).encode('utf-8-sig') + b'Bad\x96,1000,1 year\n')
        self.assertEqual(rows, [])
        self.assertIn('Mixed or ambiguous', output)

    def test_one_year_or_less_is_not_a_multi_year_agreement(self):
        for duration in ('1 year or less', 'one year or less', 'one year', '1 year',
                         'Less than 1 year', '< 1 year', 'One-time', 'Once only', 'one-off'):
            with self.subTest(duration=duration):
                self.assertEqual(classify_grant_type({"duration": duration}), 'one_off')
        for duration in ('Multi-year', 'more than one year', '2 years', '10 years'):
            with self.subTest(duration=duration):
                self.assertEqual(classify_grant_type({"duration": duration}), 'multi_year')
