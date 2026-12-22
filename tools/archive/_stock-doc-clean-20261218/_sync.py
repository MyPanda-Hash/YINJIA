"""只向现场同步器添加 401 个精确外部 ID 的排除。原脚本校验后才替换。"""
import base64
import hashlib
import json
from _scope import manifest,OUT,ROOT

OLDCORE = "c558306bcc2b00ff0f490372514fb33fcf19229a85e32b437b287107947beb67"
PREFIX = r"""
$dir='C:\yinjia\jdy-sync-server'
$live=Join-Path $dir 'sync-core.mjs'
$list=Join-Path $dir 'HSDZ_MES.sale-out-exclusions.json'
$stage=Join-Path $dir 'sync-core-stock1686-20261218.mjs'
$old='C:\yinjia\backup\sync-core.pre-stock1686-20261218.mjs'
Set-Location $dir
"""
def sha(data):
    return hashlib.sha256(data).hexdigest()


def build():
    before=base64.b64decode((OUT/"core.txt").read_bytes())
    assert sha(before)==OLDCORE
    text=before.decode()
    local=(ROOT/"deploy/sync-core.mjs").read_text(encoding="utf8")
    # 现场另有出货单字段差异，只搬本次 3 段，保持其它字节完全不变。
    for left,right in [
            ("const HERE = dirname(fileURLToPath(import.meta.url));\n","  return new Set(ids);\n}\n"),
            ("      const excluded = excludedSaleOutIds(","        if (forced) return true;"),
            ("      if (excludedCount) log(","      log(")]:
        i=local.index(left)
        j=local.index(right,i+len(left))
        if left.startswith("const"):
            j+=len(right)
            anchor=left
        elif "const excluded" in left:
            anchor="      const changedRows = rows.filter((row) => {\n        const id = String(row.id).trim();\n"
        else:
            anchor="      const skipped = rows.length - changedRows.length;\n"
            i-=len(anchor)
            assert local[i:].startswith(anchor)
        assert text.count(anchor)==1
        text=text.replace(anchor,local[i:j])
    assert len(text.splitlines())==len(before.splitlines())+20
    rows=manifest()
    ids=sorted(r[9] for r in rows if r[0]=="SALE_OUT" and r[4]=="金蝶旧批")
    keep=[r[9] for r in rows if r[4]=="金蝶同步"]
    assert len(set(ids))==len(ids)==401 and all(v.isdigit() and len(v)==19 for v in ids)
    assert len(set(keep))==5450 and not set(ids).intersection(keep)
    return text.encode(),(json.dumps(ids,separators=(",",":"))+"\n").encode()


def install(transfer):
    core,ids=build()
    script=PREFIX+rf"""
if((Get-FileHash $live).Hash -ne '{OLDCORE}' -or (Test-Path $stage) -or (Test-Path $old) -or (Test-Path $list)){{throw 'old version or path'}}
$b64=[Text.Encoding]::UTF8.GetString($raw)|ConvertFrom-Json
[IO.File]::WriteAllBytes($stage,[Convert]::FromBase64String($b64.core))
if((Get-FileHash $stage).Hash -ne '{sha(core)}'){{throw 'stage hash'}}
& node --check $stage
if($LASTEXITCODE){{throw 'syntax'}}
[IO.File]::WriteAllBytes($list,[Convert]::FromBase64String($b64.ids))
if((Get-FileHash $list).Hash -ne '{sha(ids)}'){{throw 'list hash'}}
& node --input-type=module -e "import {{excludedSaleOutIds as f}} from './sync-core-stock1686-20261218.mjs';if(f('HSDZ_MES','SALE_OUT').size!==401||f('HSDZ_MES_TEST','SALE_OUT').size||f('HSDZ_MES','PU_ORDER').size)process.exit(2)"
if($LASTEXITCODE){{throw 'filter'}}
if((Get-FileHash $live).Hash -ne '{OLDCORE}'){{throw 'concurrent change'}}
[IO.File]::Replace($stage,$live,$old)
(Get-FileHash $live).Hash
(Get-FileHash $old).Hash
(Get-FileHash $list).Hash
Get-Date -Format s
"""
    data=json.dumps({"core":base64.b64encode(core).decode(),"ids":base64.b64encode(ids).decode()}).encode()
    out=transfer("install",script,data)
    (OUT/"install.txt").write_text(out,encoding="utf8")
    if out.lower().splitlines()[:3]!=[sha(core),OLDCORE,sha(ids)]:
        raise RuntimeError("install receipt")


if __name__=="__main__":
    core,ids=build()
    print(sha(core),sha(ids))
    (OUT/"sync-core-stock1686.mjs").write_bytes(core)
