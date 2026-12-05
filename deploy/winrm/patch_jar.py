#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
patch_jar.py — 只把**变更的 class + 前端静态**补进服务器上的 app.jar(2026-12-01)

为什么要它:GitHub 今天时通时不通,`deploy_src.py`(服务器自己拉源码构建)在推送/拉取失败时用不了;
而整包 94MB 走 WinRM 上传要 20~40 分钟。这里只上传**真正变的文件**(几 MB),
在服务器上用 `jar uf` 覆盖 `BOOT-INF/classes/…`,lib 一个字节不动 —— 与 AGENTS.md §3 的
「只改后端 class 时用 jar uf 只覆盖 BOOT-INF/classes」是同一套手法。

用法:
    python patch_jar.py --classes ButtonService MobilePickController
    python patch_jar.py --classes ... --static          # 连前端静态一起补(默认不补)
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import os
import sys
import time
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from winrm_client import Server, load_config  # noqa: E402

# 分块大小(**实测上限,别再调大**):
#   pywinrm 的 run_ps 走 `-EncodedCommand`,脚本文本进 UTF-16(×2)再 base64(×4/3);
#   本服务器(36.140.66.163:5985)实测 2000 字符能过、4000 字符报
#   `The command line is too long`(Windows WSMan CreateProcess 限制)。
#   取 1800 留余量 ⇒ 4MB 的 base64 约 2300 块、约 8~12 分钟(整包静态)。
#   ⚠ 2026-12-08 之前这里写 24KB,在改过 WinRM 配置的服务器上必然失败。
CHUNK = 1800
ROOT = Path(r"D:\YINJIA-main")
CLS = ROOT / "backend" / "target" / "classes"
STATIC = ROOT / "backend" / "src" / "main" / "resources" / "static"


def say(m):
    print(m, flush=True)


def build_zip(classes: list[str], with_static: bool, out: Path) -> list[str]:
    """把要替换的文件按 jar 内的路径装进 zip。返回文件清单。"""
    picked: list[str] = []
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        # ① 后端 class:按类名匹配 ButtonService.class / ButtonService$Xxx.class
        for name in classes:
            hits = list(CLS.rglob(f"{name}.class")) + list(CLS.rglob(f"{name}$*.class"))
            if not hits:
                raise SystemExit(f"[失败] 找不到 class:{name}")
            for f in hits:
                rel = f.relative_to(CLS).as_posix()
                arc = "BOOT-INF/classes/" + rel
                z.write(f, arc)
                picked.append(arc)
            say(f"    + {len(hits)} 个 class:{name}")
        # ② 前端静态
        if with_static:
            if not STATIC.exists():
                raise SystemExit(f"[失败] 没有静态目录:{STATIC}")
            n = 0
            for f in STATIC.rglob("*"):
                if f.is_file():
                    rel = f.relative_to(STATIC).as_posix()
                    z.write(f, "BOOT-INF/classes/static/" + rel)
                    picked.append("BOOT-INF/classes/static/" + rel)
                    n += 1
            say(f"    + {n} 个前端静态文件")
    return picked


def upload(s, local: Path, remote: str) -> str:
    b64 = base64.b64encode(local.read_bytes()).decode("ascii")
    n = (len(b64) + CHUNK - 1) // CHUNK
    tmp = remote + ".b64"
    say(f"[上传] {local.stat().st_size/1024/1024:.2f} MB → base64 {len(b64)/1024/1024:.2f} MB,{n} 块")
    s.ps(f"if (Test-Path '{tmp}') {{ Remove-Item '{tmp}' -Force }}")
    t0 = time.time()
    for i in range(n):
        part = b64[i * CHUNK:(i + 1) * CHUNK]
        mode = "WriteAllText" if i == 0 else "AppendAllText"
        ps = f"[IO.File]::{mode}('{tmp}', '{part}')"
        for attempt in range(3):
            try:
                rc, out, err = s.ps(ps)
                if rc == 0:
                    break
                raise RuntimeError(err[:200])
            except Exception as e:
                if attempt == 2:
                    raise SystemExit(f"[失败] 第 {i+1}/{n} 块重试 3 次仍失败:{e}")
                time.sleep(2)
        if (i + 1) % 60 == 0 or i + 1 == n:
            el = time.time() - t0
            say(f"       {(i+1)/n*100:5.1f}%  {(i+1)*CHUNK/1024/1024/el:.2f} MB/s")
    ps = rf"""
$out = '{remote}'
if (Test-Path $out) {{ Remove-Item $out -Force }}
$b = Get-Content -LiteralPath '{tmp}' -Raw
[IO.File]::WriteAllBytes($out, [Convert]::FromBase64String($b))
Remove-Item '{tmp}' -Force
Write-Output ('UPLOADED sha=' + (Get-FileHash $out -Algorithm SHA256).Hash + ' size=' + (Get-Item $out).Length)
"""
    rc, out, err = s.ps(ps)
    say("    " + out.strip())
    return hashlib.sha256(local.read_bytes()).hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--classes", nargs="+", required=True)
    ap.add_argument("--static", action="store_true")
    ap.add_argument("--no-restart", action="store_true")
    a = ap.parse_args()

    os.environ.setdefault("NO_PROXY", "*")
    os.environ.setdefault("no_proxy", "*")
    os.environ.setdefault("YJ_WINRM_TRANSPORT", "basic")
    cfg = load_config()
    inst = cfg["server"]["install_dir"]
    task = cfg["server"]["task_name"]
    s = Server(cfg, prompt=False)

    stage = ROOT / "_scratch" / "mobile-test-bom-20261130" / "patch"
    stage.mkdir(parents=True, exist_ok=True)
    zp = stage / "patch.zip"
    say("[1] 打包变更文件")
    picked = build_zip(a.classes, a.static, zp)
    local_sha = hashlib.sha256(zp.read_bytes()).hexdigest()
    say(f"    {len(picked)} 个文件,zip {zp.stat().st_size/1024/1024:.2f} MB,sha={local_sha[:16]}…")

    remote_dir = rf"{inst}\..\yj-patch"
    say("[2] 上传到服务器")
    remote_zip = remote_dir + r"\patch.zip"
    s.ps(rf"New-Item -ItemType Directory -Force -Path '{remote_dir}' | Out-Null")
    upload_sha = upload(s, zp, remote_zip)
    if upload_sha != local_sha:
        raise SystemExit("[失败] 上传后 SHA256 不一致")

    say("[3] 备份 + 停应用 + jar uf")
    ps = rf"""
$inst = '{inst}'
$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
New-Item -ItemType Directory -Force -Path "$inst\backup" | Out-Null
$bak = "$inst\backup\app-$ts.jar"
Copy-Item "$inst\app.jar" $bak -Force
Write-Output ('BACKUP ' + $bak)
schtasks /end /tn '{task}' 2>$null | Out-Null
Start-Sleep -Seconds 2
Get-Process java -ErrorAction SilentlyContinue | Where-Object {{ $_.Path -like "$inst*" }} | Stop-Process -Force
Start-Sleep -Seconds 2
$stage = '{remote_dir}\x'
if (Test-Path $stage) {{ Remove-Item $stage -Recurse -Force }}
Expand-Archive -Path '{remote_zip}' -DestinationPath $stage -Force
Push-Location $stage
& jar uf "$inst\app.jar" BOOT-INF
Pop-Location
if ($LASTEXITCODE -ne 0) {{ Write-Output 'JAR-UF-FAIL'; exit 1 }}
Write-Output ('JAR-SHA ' + (Get-FileHash "$inst\app.jar" -Algorithm SHA256).Hash)
"""
    rc, out, err = s.ps(ps)
    say(out)
    if rc != 0:
        raise SystemExit(f"[失败] jar uf 出错:{err[:300]}")

    if a.no_restart:
        say("[4] 按 --no-restart 不启动")
        return 0

    say("[4] 启动并验证")
    s.ps(rf"schtasks /run /tn '{task}'")
    base = f"http://{cfg['server']['host']}:{cfg['server']['app_port']}"
    import json
    import urllib.request
    ok = False
    for i in range(1, 41):
        time.sleep(6)
        try:
            req = urllib.request.Request(
                base + "/api/auth/login",
                data=json.dumps({"userName": cfg["server"]["app_user"], "password": cfg["server"]["app_pass"]}).encode(),
                headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=8) as r:
                j = json.loads(r.read().decode("utf-8"))
            if j.get("code") == 200:
                say(f"    登录验证通过(第 {i} 次探测)")
                ok = True
                break
        except Exception:
            pass
    if not ok:
        raise SystemExit("[失败] 4 分钟内没能登录,查服务器日志")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
