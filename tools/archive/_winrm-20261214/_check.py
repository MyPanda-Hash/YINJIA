"""只读核对 WinRM 目标、上线版本、双库迁移及脚本依赖。凭据由运行环境注入。"""
import contextlib
import io
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "deploy" / "winrm"))
import deploy_src
import winrm_client

OUT = ROOT / "_scratch" / "winrm-20261214"
DBS = ("HSDZ_MES", "HSDZ_MES_TEST")
HOST = "36.140.66.163"


def server():
    os.environ["NO_PROXY"] = HOST
    os.environ["YJ_WINRM_TRANSPORT"] = "ntlm"
    cfg = winrm_client.load_config()
    srv = cfg["server"]
    assert srv["host"] == HOST and srv["winrm_port"] == 5985
    assert srv["install_dir"] == r"C:\yinjia" and srv["task_name"] == "YINJIA-MES"
    s = winrm_client.Server(cfg, prompt=False)
    assert s.ping().strip().upper() == "ECS-38508784"
    return s


def query(s, db, sql):
    assert db in DBS and '"' not in sql
    cmd = f"""$ErrorActionPreference='Stop'
    & sqlcmd -S localhost -E -d {db} -b -I -h -1 -W -s '|' -Q "SET NOCOUNT ON; {sql}"
    if ($LASTEXITCODE) {{exit 1}}"""
    return s.ps(cmd, check=True)[1]


def check(s, record):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        deploy_src.verify(s, s.cfg)
    for line in buf.getvalue().splitlines():
        if re.match(r"^\s*(jar|size|ledger|chunk|built)\s+", line):
            record(line.strip())
    record(s.ps(r"""Get-Date -Format s
    (Get-ScheduledTask -TaskName 'YINJIA-MES').State
    [math]::Round((Get-PSDrive C).Free/1GB,2)
    Test-Path 'C:\yj-deploy'
    Test-Path 'C:\yinjia\backup'""", check=True)[1])
    for db in DBS:
        record(db)
        record(query(s, db, """SELECT IS_SRVROLEMEMBER('sysadmin'),
          (SELECT COUNT(*) FROM yj_schema_log), (SELECT COUNT(*) FROM yj_panel),
          (SELECT COUNT(*) FROM yj_field), (SELECT COUNT(*) FROM yj_form_approval),
          COL_LENGTH('dbo.yj_form_approval','self_audit');
          SELECT script_name, content_hash FROM yj_schema_log
          WHERE script_name LIKE 'migrate-%-2026121%.sql' ORDER BY script_name;
          SELECT COUNT(*) FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id=x.单头id
          WHERE d.状态=N'未完成' AND ISNULL(d.领料类型,N'组装')=N'组装'
          AND ISNULL(LTRIM(RTRIM(d.领料单号)),N'')=N'' AND ISNULL(x.实领数量,0)<>0;
          SELECT COUNT(*) FROM bs_wh WHERE 仓库编码='CP-02';
          SELECT name FROM sys.tables WHERE name IN ('wo_mixing_list','wo_pick_doc','wo_pick_line',
           'wo_finish_label_detail','wo_carb_batch','bs_finish_bin_scope','wo_mix_weigh',
           'qc_tc_in','bd_sale_out','bl_sale_out','bd_finish_in','bl_finish_in','qc_insp_rec',
           'form_flow_link') ORDER BY name"""))
    assert "chunk" in buf.getvalue() and "built" in buf.getvalue()


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / "check.log").open("w", encoding="utf-8") as fp:
        def record(line):
            print(line, file=fp, flush=True)
        try:
            record("CHECK")
            s = server()
            record("CONNECTED")
            check(s, record)
            record("RESULT: CHECK-OK")
        except Exception as exc:
            record("RESULT: FAIL-" + type(exc).__name__)
            raise SystemExit(1)
