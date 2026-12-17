"""只读核对第 162 版公开前端。使用发布时记录的大小及 SHA-256 前 16 位，禁止跟随重定向。"""
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
import re

import requests

root = Path.cwd()
record = Path(__file__).with_name('external-baseline.txt')
lines = record.read_text(encoding='utf8').splitlines()
assert len(lines) == 14 and lines[-1] == 'RESULT: EXTERNAL-OK 13'
check = (root / 'tools/archive/_release-162-20261217/_external.py').read_text(encoding='utf8')
base = re.search(r'^site = "([^"]+)"', check, re.M).group(1)
session = requests.Session()


def fetch(asset):
    response = session.get(base + asset, timeout=15, allow_redirects=False)
    assert response.status_code == 200
    return response.content


print('UTC', datetime.now(timezone.utc).isoformat(timespec='seconds'))
entry = re.search(rb'assets/index-[\w-]+\.js', fetch('')).group().decode()
print('entry', entry)
assert entry == lines[0].split()[0] == 'assets/index-D8x_zdiM.js'
for row in lines[:-1]:
    asset, size, old_digest = row.split()
    assert re.fullmatch(r'assets/[\w-]+\.js', asset)
    data = fetch(asset)
    checksum = sha256(data).hexdigest()
    assert len(data) == int(size) and len(old_digest) == 16 and checksum.startswith(old_digest)
    print(asset, len(data), checksum, flush=True)
    if 'PanelxList-' in asset:
        cfg = re.search(rb'QC_PROC_INSP:[\w$]+,QC_ASM_INSP:[\w$]+,QC_FIRST_INSP:[\w$]+,PU_ORDER:[\w$]+,SO_ORDER:[\w$]+,SUPPLIER_PU_ORDER:[\w$]+,QC_INSP_REC:[\w$]+\}', data)
        print('status tab configuration', cfg.group().decode() if cfg else 'verify in source')
print('MATCH', len(lines) - 1)
