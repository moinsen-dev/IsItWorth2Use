"""A small functional probe with an original German text, no microphone or model."""
import json
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path("engine/src").resolve()))
from mimvox_engine.textimport import text_import

sample = Path("/tmp/leseprobe.txt")
sentence = "Am Hamburger Hafen beginnt unsere erste gemeinsame Hörprobe."
sample.write_text(sentence, encoding="utf-8")
result = text_import(SimpleNamespace(data_dir="/tmp/audio-data", runtime={}), {"path": str(sample), "language": "de"})
assert result["language"] == "de"
assert result["words"] == 8
assert sentence in " ".join(chapter["text"] for chapter in result["chapters"])
print(json.dumps({"Sprache": result["language"], "Wörter": result["words"], "Kapitel": len(result["chapters"]), "Text vollständig": True}, ensure_ascii=False))
