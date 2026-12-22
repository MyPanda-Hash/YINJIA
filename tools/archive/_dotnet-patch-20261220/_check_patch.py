"""用项目 WinRM 只读核对 MES 主机，报告仅保存在本机 _scratch。"""
from datetime import datetime
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "_winrm-20261214"))
from _check import ROOT, server


def main():
    if sys.argv[1:] not in ([], ["--startup"]):
        raise SystemExit("Usage: _check_patch.py [--startup]")
    startup = bool(sys.argv[1:])
    out = ROOT / "_scratch/dotnet-patch-20261220"
    out.mkdir(parents=True, exist_ok=True)
    suffix = "-startup.json" if startup else ".json"
    path = out / (datetime.now().strftime("%Y%m%d-%H%M%S") + suffix)
    name = "Check-MesStartup.ps1" if startup else "Check-DotNetPatch.ps1"
    ps = Path(__file__).with_name(name).read_text(encoding="utf-8-sig")
    # 去掉整行注释和缩进，避免超过远端命令长度限制。
    script = "\n".join(line.strip() for line in ps.splitlines() if not line.lstrip().startswith("#"))
    stage = "connect"
    try:
        session = server()
        stage = "inventory"
        report = json.loads(session.ps(script, check=True)[1])
    except Exception as exc:
        report = {"stage": stage, "error": type(exc).__name__}
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return int("error" in report)


if __name__ == "__main__":
    sys.exit(main())
