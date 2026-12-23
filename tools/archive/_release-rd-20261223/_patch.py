"""#178 后续：只替换恢复服务，在现役包副本验证并备份后切换，不运行迁移。"""
import contextlib
import hashlib
import io
from pathlib import Path
import re
import sys
import time
import zipfile

from _app import ROOT, go, last, stage, git, require, server, DBS, metadata
import _app as app
import patch_jar

out = ROOT / "_scratch/rd-withdrawn"
old = "A5B7D297AE8E899A0A09B3FAD4B8C89618E5313A09385C713F36DAFF91455A8B"
entry = "assets/index-DKQ4vbbq.js"
sha = git("rev-parse", "origin/codex/rd-draft-rescue")
source = "backend/src/main/java/com/yinjia/mes/service/ProductDraftRecovery.java"
assert sha == sys.argv[2] and git("diff","--name-only","4c7e4b52e3",sha,"--","backend","frontend") == source
assert (out/source).read_text("utf8").strip() == git("show",sha+":"+source)
for m in (app, go, last, stage):
    m.OLD, m.SHA, m.ENTRY = old, sha, entry
work = "C:\\yj-deploy\\rd-"+sha[:10]
jar = work + "\\candidate.jar"


def prepare(s, log):
    app.check(s,log)
    patch_jar.CLS = out/"backend/target/classes"
    z = out/"classes.zip"
    paths = patch_jar.build_zip(["ProductDraftRecovery"],False,z)
    assert len(paths)==3 and all(re.fullmatch(r"BOOT-INF/classes/com/yinjia/mes/service/ProductDraftRecovery(\$1|\$Permit)?\.class",p) for p in paths)
    with zipfile.ZipFile(z) as f:
        hashes = [hashlib.sha256(f.read(p)).hexdigest() for p in paths]
    assert not s.exists(work)
    s.ps(f"New-Item -ItemType Directory -Path '{work}' -ErrorAction Stop | Out-Null",check=True)
    digest = patch_jar.upload(s,z,work+"\\classes.zip")
    names = ",".join("'"+p+"'" for p in paths)
    lines = s.ps(rf"""
$ErrorActionPreference='Stop'
Set-Location '{work}'
if((Get-FileHash classes.zip).Hash -ne '{digest}') {{exit 1}}
Expand-Archive classes.zip -DestinationPath .
Copy-Item 'C:\yinjia\app.jar' candidate.jar
if((Get-FileHash candidate.jar).Hash -ne '{old}') {{exit 2}}
$jdk=Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Directory -Filter 'jdk-25*' | Select-Object -First 1
& "$($jdk.FullName)\bin\jar.exe" uf candidate.jar BOOT-INF
if($LASTEXITCODE) {{exit 3}}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead('{jar}')
$h=[Security.Cryptography.SHA256]::Create()
try {{
 foreach($name in @({names},'BOOT-INF/classes/static/{entry}')) {{
   $f=$zip.GetEntry($name).Open()
   try {{ [BitConverter]::ToString($h.ComputeHash($f)).Replace('-','') }} finally {{$f.Dispose()}}
 }}
}} finally {{$zip.Dispose()}}
""",check=True)[1].lower().splitlines()
    require(lines == hashes+["4903208f779c4b468a54caf495925744732d495ce8c00215ac7833ae992b7cfa"],"hashes")
    info = last.jar_info(s,jar)
    require(info[0]==entry,"entry")
    log("CLASS "+str(len(paths))+" JS "+lines[-1])
    log("CANDIDATE "+" ".join(info))
    go.backup(s,time.strftime("%Y%m%d-%H%M%S"),log)
    log("RESULT: BACKUP-OK")


def run(s, log):
    if sys.argv[1]=="prepare":
        return prepare(s,log)
    text=(out/"prepare.log").read_text("utf8")
    require(text.rstrip().endswith("RESULT: BACKUP-OK") and text.count("VERIFIED ")==2 and "OLD-JAR " in text,"backup")
    info=last.jar_info(s,jar)
    require("CANDIDATE "+" ".join(info) in text,"candidate")
    if sys.argv[1]=="swap":
        require(any(sha[:10] in l and info[1][:8] in l and "待执行" in l for l in (ROOT/"deploy/部署台账.md").read_text("utf8").splitlines()),"ledger")
        app.check(s,log)
        require(s.ps(r"(Get-FileHash C:\yinjia\app.jar).Hash",check=True)[1]==old,"current")
        cfg=dict(s.cfg,server=dict(s.cfg["server"],host="127.0.0.1"))
        with contextlib.redirect_stdout(io.StringIO()):
            rollback=last.deploy_src.swap_and_restart(s,cfg,jar,True)
        log("ROLLBACK "+rollback)
        require(s.ps(f"(Get-FileHash '{rollback}').Hash",check=True)[1]==old,"rollback")
        log("RESULT: SWAP-OK")
    else:
        require(last.jar_info(s,go.APP)==info,"deployed")
        last.app(s,log,info[1],entry)
        for db in DBS:
            metadata(s,db,log)
        go.smoke(s,log)
        log("RESULT: ALL-OK")


phase=sys.argv[1]
assert phase in ("prepare","swap","verify","recheck")
with (out/(phase+".log")).open("x",encoding="utf8") as fp:
    def log(line):
        print(time.strftime("%H:%M:%S"),line,file=fp,flush=True)
    try:
        run(server(),log)
    except Exception as exc:
        log("FAIL "+type(exc).__name__+" line "+str(exc.__traceback__.tb_next.tb_lineno if exc.__traceback__.tb_next else 0))
        raise
