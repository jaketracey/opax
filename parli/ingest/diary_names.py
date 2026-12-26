"""Source-specific NSW diary corrections shared by the loader and the standalone exporter."""

_SAFFIN_Q3_2026 = (
    "https://www.nsw.gov.au/sites/default/files/noindex/2026-10/minister-saffin-dairy-disclosure-2026-q3.pdf"
)


def nsw_diary_surname(surname: str, source_url: str) -> str:
    # The Cabinet Office lists the same portfolio for Q1–Q3. This one filename
    # spells "diary" as "dairy", which the filename parser takes for a second surname.
    if source_url == _SAFFIN_Q3_2026 and surname == "Saffin Dairy":
        return "Saffin"
    return surname
