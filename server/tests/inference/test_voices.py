"""The voices people in the app are given, and who reads for them. No requests."""
from pathlib import Path
import re

from server.app.inference import voices

ROOT = Path(__file__).resolve().parents[3]


def test_everybody_in_an_open_village_is_read_by_somebody():
    regions = (ROOT / "content/world/world-regions.yaml").read_text(encoding="utf-8")
    given = set(re.findall(r"\bvoice: (\w+)", regions))
    assert given and given <= set(voices.VOICES)


def test_every_voice_is_a_person_of_its_own():
    assert len(set(voices.VOICES.values())) == len(voices.VOICES)
    assert all(re.fullmatch(r"[A-Za-z0-9]{20}", voice) for voice in voices.VOICES.values())
