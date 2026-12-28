"""kaynak.html'e görselleri gömer, tek dosyalık index.html üretir: python3 docs/prototip/v4/yap.py"""
import base64
import json
from pathlib import Path

here = Path(__file__).parent
images = {path.stem.removeprefix("u-"): path for path in sorted(here.parent.glob("u-*.webp"))}
images["raf"] = here.parent / "raf.jpg"
mime = {".webp": "image/webp", ".jpg": "image/jpeg"}
data = {name: f"data:{mime[path.suffix]};base64,{base64.b64encode(path.read_bytes()).decode()}" for name, path in images.items()}
source = (here / "kaynak.html").read_text(encoding="utf-8")
page = source.replace("/*GORSELLER*/{}", json.dumps(data))
assert page != source, "görsel yeri bulunamadı"
(here / "index.html").write_text(page, encoding="utf-8")
