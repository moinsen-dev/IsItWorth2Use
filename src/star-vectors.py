"""Compare GitHub and portfolio descriptions with a local multilingual MiniLM model."""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys

os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_PROGRESS_BARS="1", TOKENIZERS_PARALLELISM="false")
import numpy as np

root = Path.home() / ".cache/huggingface/hub/models--sentence-transformers--paraphrase-multilingual-MiniLM-L12-v2"
model_path = Path(os.environ["LAB_STAR_MODEL"]) if os.getenv("LAB_STAR_MODEL") else root / "snapshots" / (root / "refs/main").read_text().strip()
model_path = model_path.resolve(strict=True)
version = str(model_path) + str((model_path / "model.safetensors").stat().st_mtime_ns)
data = json.load(sys.stdin)
texts = data["projects"] + data["repos"]
private = {len(data["projects"]) + i for i in data.get("private", [])}
keys = [hashlib.sha256((version + text).encode()).digest() for text in texts]
db = sqlite3.connect(sys.argv[1])
db.execute("CREATE TABLE IF NOT EXISTS vectors (hash BLOB PRIMARY KEY, vector BLOB NOT NULL)")
cache = {key: np.frombuffer(blob, dtype=np.float32) for key, blob in db.execute("SELECT hash,vector FROM vectors")}
missing = sorted((i for i, key in enumerate(keys) if key not in cache), key=lambda i: len(texts[i]))
if missing:
    import torch
    from transformers import AutoModel, AutoTokenizer

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    tok = AutoTokenizer.from_pretrained(model_path, local_files_only=True, trust_remote_code=False)
    net = AutoModel.from_pretrained(model_path, local_files_only=True, trust_remote_code=False,
                                    use_safetensors=True).to(device).eval()
    with torch.inference_mode():
        for start in range(0, len(missing), 48):
            batch = missing[start:start + 48]
            inputs = tok([texts[i] for i in batch], padding=True, truncation=True,
                         max_length=128, return_tensors="pt").to(device)
            mask = inputs["attention_mask"].unsqueeze(-1)
            pooled = (net(**inputs).last_hidden_state * mask).sum(1) / mask.sum(1)
            vectors = torch.nn.functional.normalize(pooled).float().cpu().numpy()
            if not np.isfinite(vectors).all():
                raise ValueError("Invalid vector")
            for i, vec in zip(batch, vectors):
                cache[keys[i]] = vec
                if i not in private:
                    db.execute("INSERT OR REPLACE INTO vectors VALUES(?,?)", (keys[i], vec.tobytes()))
            db.commit()
db.close()
n = len(data["projects"])
vectors = np.stack([cache[key] for key in keys])
scores = vectors[n:] @ vectors[:n].T
print(json.dumps([[[int(i), round(float(row[i]), 4)] for i in row.argsort()[::-1][:24]]
                  for row in scores], separators=(",", ":")))
