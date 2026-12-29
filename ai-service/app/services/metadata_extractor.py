import re
from typing import List, Optional

from app.schemas.analysis import ExtractedMetadata

MONTH_PATTERN = (
    r"(?:January|February|March|April|May|June|July|August|September|October|November|December|"
    r"Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)"
)

DATE_REGEXES = [
    re.compile(rf"\b({MONTH_PATTERN}\s+\d{{1,2}},\s+\d{{4}})\b", re.IGNORECASE),
    re.compile(r"\b(\d{4}-\d{2}-\d{2})\b"),
    re.compile(r"\b(\d{1,2}/\d{1,2}/\d{4})\b"),
]

PERIOD_REGEXES = [
    re.compile(r"\b(Q[1-4]\s*(?:CY|FY)?\s*\d{4})\b", re.IGNORECASE),
    re.compile(r"\b((?:1st|2nd|3rd|4th)\s+Quarter\s*(?:of\s*)?\d{4})\b", re.IGNORECASE),
    re.compile(r"\b((?:CY|FY)\s*\d{4})\b", re.IGNORECASE),
    re.compile(rf"\b({MONTH_PATTERN}\s*[-\u2013to]+\s*{MONTH_PATTERN}\s+\d{{4}})\b", re.IGNORECASE),
    re.compile(rf"\b({MONTH_PATTERN}\s+\d{{4}})\b", re.IGNORECASE),
]

LGU_REGEX = re.compile(
    r"\b((?:\[DEMO\]\s*)?(?:Municipality|City|Province|Barangay)\s+of\s+[A-Z][A-Za-z0-9\s\-]{2,45})",
    re.MULTILINE,
)

REF_REGEX = re.compile(
    r"\b((?:Resolution|Memorandum|Memo|Ordinance|Executive Order|EO|Tracking|Ref(?:erence)?)\s*(?:No\.?|#)\s*[A-Za-z0-9\-/]+)",
    re.IGNORECASE,
)

PROGRAM_REGEX = re.compile(
    r"(?:Program|Project)\s*(?:Name|Title)?\s*:\s*([^\n.;]{4,90})|\b(Seal of Good Local Governance|SGLG|Full Disclosure Policy|FDP|BDRRMC|Lupong Tagapamayapa|SubayBAYAN|SBDP|ADAC|POC)\b",
    re.IGNORECASE,
)


def extract_metadata(text: str, predicted_category_label: Optional[str] = None) -> ExtractedMetadata:
    if not text or len(text.strip()) < 10:
        return ExtractedMetadata(document_category=predicted_category_label)

    lines = [ln.strip() for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("--- Page")]

    # Title heuristic: explicit Subject/Title line or first meaningful non-boilerplate header line
    doc_title: Optional[str] = None
    for line in lines[:12]:
        subj = re.match(r"^(?:Subject|Title|Re)\s*:\s*(.+)$", line, re.IGNORECASE)
        if subj and len(subj.group(1).strip()) >= 4:
            doc_title = subj.group(1).strip()[:180]
            break
    if not doc_title:
        for line in lines[:8]:
            if len(line) >= 8 and not re.match(r"^(Republic of the Philippines|Department of the Interior|Province of)", line, re.IGNORECASE):
                doc_title = line[:180]
                break

    # Reporting period
    reporting_period: Optional[str] = None
    explicit_period = re.search(r"Reporting\s+Period\s*:\s*([^\n]{3,60})", text, re.IGNORECASE)
    if explicit_period:
        reporting_period = explicit_period.group(1).strip()
    else:
        for rx in PERIOD_REGEXES:
            m = rx.search(text)
            if m:
                reporting_period = m.group(1).strip()
                break

    # Date
    doc_date: Optional[str] = None
    explicit_date = re.search(r"(?:Date|Dated)\s*:\s*([^\n]{4,40})", text, re.IGNORECASE)
    if explicit_date:
        doc_date = explicit_date.group(1).strip()
    else:
        for rx in DATE_REGEXES:
            m = rx.search(text)
            if m:
                doc_date = m.group(1).strip()
                break

    # LGU Name
    lgu_name: Optional[str] = None
    lgu_match = LGU_REGEX.search(text)
    if lgu_match:
        lgu_name = re.sub(r"\s+", " ", lgu_match.group(1)).strip(" ,.;:")

    # Program Name
    program_name: Optional[str] = None
    prog_match = PROGRAM_REGEX.search(text)
    if prog_match:
        program_name = (prog_match.group(1) or prog_match.group(2) or "").strip() or None

    # Reference numbers
    refs = sorted(set(re.sub(r"\s+", " ", m.group(1)).strip() for m in REF_REGEX.finditer(text)))[:10]

    return ExtractedMetadata(
        document_title=doc_title,
        reporting_period=reporting_period,
        date=doc_date,
        lgu_name=lgu_name,
        document_category=predicted_category_label,
        program_name=program_name,
        reference_numbers=refs,
    )
