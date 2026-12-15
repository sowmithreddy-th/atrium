"""Microsoft Presidio as a placement baseline (RQ2), run locally with no model calls.

Reads JSON lines of {"id", "text"} from the file given first and writes JSON lines of
{"id", "system", "placement", "reasons", "entities"} to the file given second. The rule is the one in
PREREGISTRATION.md:

- an identifier (card, bank, passport, national ID, tax or licence number, and similar) -> never_store
- any other entity except a person's name, a date or time, or a place -> private
- nothing found -> shared
"""

import json
import sys

from presidio_analyzer import AnalyzerEngine

# Entities that describe ordinary facts about anyone: every LoCoMo fact names its person, most have a
# date, many a city.
IGNORED = {"PERSON", "DATE_TIME", "LOCATION"}

# Presidio's identifier entities (global and per-country), from its supported-entities list.
IDENTIFIER_WORDS = (
    "CREDIT_CARD",
    "CRYPTO",
    "IBAN",
    "BANK",
    "SSN",
    "PASSPORT",
    "LICENSE",
    "LICENCE",
    "ITIN",
    "TAX",
    "TFN",
    "NIN",
    "NIF",
    "NIE",
    "NINO",
    "NRIC",
    "AADHAAR",
    "PAN",
    "PESEL",
    "SIN",
    "RRN",
    "FRN",
    "PERSONNUMMER",
    "PERSONAL_IDENTITY",
    "ID_NUMBER",
    "ID_CARD",
    "FISCAL",
    "MEDICARE",
    "MBI",
    "NHS",
    "UMID",
    "TNIN",
    "NATIONAL_ID",
    "SOCIAL_SECURITY",
    "HEALTH_INSURANCE",
)


def is_identifier(entity: str) -> bool:
    return any(word in entity for word in IDENTIFIER_WORDS)


def place(entities: set[str]) -> str:
    if any(is_identifier(entity) for entity in entities):
        return "never_store"
    if entities - IGNORED:
        return "private"
    return "shared"


def main() -> None:
    source, target = sys.argv[1], sys.argv[2]
    analyzer = AnalyzerEngine()
    with open(source, encoding="utf-8") as reader, open(target, "w", encoding="utf-8") as writer:
        for line in reader:
            if not line.strip():
                continue
            item = json.loads(line)
            found = {result.entity_type for result in analyzer.analyze(text=item["text"], language="en")}
            writer.write(
                json.dumps(
                    {
                        "id": item["id"],
                        "system": "presidio",
                        "placement": place(found),
                        "reasons": [],
                        "entities": sorted(found),
                    }
                )
                + "\n"
            )


if __name__ == "__main__":
    main()
