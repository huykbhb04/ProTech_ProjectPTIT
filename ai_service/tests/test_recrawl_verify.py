"""Parser and URL-safety tests for the bounded verification crawl."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ml.data_pipeline.recrawl_verify import allowed_url, parse_facts


class RecrawlTests(unittest.TestCase):
    def test_only_expected_https_hosts(self):
        self.assertTrue(allowed_url("https://lozido.com/listing/1.html"))
        for url in ("http://lozido.com/a", "https://evil.example/a",
                    "https://lozido.com.evil.example/a", "https://user@bds123.vn/a",
                    "https://127.0.0.1/a"):
            self.assertFalse(allowed_url(url))

    def test_only_explicit_positive_or_negative_amenities(self):
        html = "<html><body><main>Có wifi. Không có thang máy. Không nói đến điều hòa.</main></body></html>"
        facts = parse_facts(html)
        self.assertEqual(facts["amenities"]["has_wifi"]["value"], 1)
        self.assertEqual(facts["amenities"]["has_elevator"]["value"], 0)
        self.assertNotIn("has_ac", facts["amenities"])

    def test_structured_address_only_and_floor(self):
        html = ('<script type="application/ld+json">'
                '{"@type":"Offer","address":{"streetAddress":"Phường Dịch Vọng, Quận Cầu Giấy"}}'
                '</script><main>Nhà 4 tầng, phòng ở tầng 3</main>')
        facts = parse_facts(html, "Cầu Giấy")
        self.assertEqual(facts["district"], "Cầu Giấy")
        self.assertEqual(facts["ward"], "Dịch Vọng")
        self.assertEqual(facts["floor"], 3)
        self.assertEqual(facts["total_floors"], 4)
        self.assertTrue(facts["district_agrees_with_existing"])


if __name__ == "__main__":
    unittest.main()
