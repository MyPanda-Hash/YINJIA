"""只读核对公开入口和关键分包，与已推送源码的干净构建逐字节比对。"""
from pathlib import Path
import hashlib
import re
import sys
import requests

dist = Path(sys.argv[1])
site = "http://36.140.66.163:8090/"
session = requests.Session()


def fetch(path):
    r = session.get(site + path, timeout=20, allow_redirects=False)
    if r.status_code != 200:
        raise RuntimeError(path + " HTTP " + str(r.status_code))
    return r.content


entry = re.search(rb"assets/index-[\w-]+\.js", fetch("")).group().decode()
if entry != re.search(rb"assets/index-[\w-]+\.js", (dist / "index.html").read_bytes()).group().decode():
    raise RuntimeError("entry " + entry)
assets = [dist / entry]
for label in ("PanelxList", "MobilePickDoc", "MobileMixDoc", "MobileSemiPrintDoc",
              "MobileMixConfirm", "MobileMixScan", "mixWeighing", "mixScan",
              "MobilePickList", "RecordSheetPanels", "OrgAdmin", "en", "ja", *sys.argv[2:]):
    asset, = (dist / "assets").glob(label+"-*.js")
    assets.append(asset)
for file in assets:
    name = file.relative_to(dist).as_posix()
    data = fetch(name)
    if data != file.read_bytes():
        raise RuntimeError(name)
    print(name, len(data), hashlib.sha256(data).hexdigest()[:16], flush=True)
print("RESULT: EXTERNAL-OK", len(assets))
