"""只读核对两张单据。只记录行标识、字段长度、操作时间和部署指纹。"""
from pathlib import Path
import os
import sys

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "_scratch" / "sample-qc-1214"
sys.path.insert(0, str(ROOT / "deploy" / "winrm"))
import winrm_client

DBS = ("HSDZ_MES", "HSDZ_MES_TEST")
HOST = "36.140.66.163"
APP = r"C:\yinjia\app.jar"


def server():
    os.environ["NO_PROXY"] = HOST
    os.environ["YJ_WINRM_TRANSPORT"] = "ntlm"
    cfg = winrm_client.load_config()
    assert cfg["server"]["host"] == HOST and cfg["server"]["winrm_port"] == 5985
    s = winrm_client.Server(cfg, prompt=False)
    assert s.ping().strip().upper() == "ECS-38508784"
    return s


def query(s, db, sql):
    assert db in DBS and '"' not in sql
    return s.ps(f"""$ErrorActionPreference='Stop'
    & sqlcmd -S localhost -E -d {db} -b -I -h -1 -W -s '|' -Q "SET NOCOUNT ON; SET LOCK_TIMEOUT 5000; {sql}"
    if ($LASTEXITCODE) {{exit 1}}""", check=True)[1]


def check(s, log):
    log(s.ps(r"""$ErrorActionPreference='Stop'
    Get-Date -Format s
    (Get-FileHash C:\yinjia\app.jar -Algorithm SHA256).Hash
    [regex]::Match((Invoke-WebRequest http://127.0.0.1:8090/ -UseBasicParsing).Content,'assets/index-[\w-]+\.js').Value
    (Get-ScheduledTask -TaskName 'YINJIA-MES').State
    [math]::Round((Get-PSDrive C).Free/1GB,2)""", check=True)[1])
    for db in DBS:
        log(db)
        log(query(s, db, """SELECT (SELECT COUNT(*) FROM yj_schema_log),(SELECT COUNT(*) FROM yj_panel),
           (SELECT COUNT(*) FROM yj_field),COL_LENGTH('dbo.yj_form_approval','self_audit');
        SELECT 'FOUR',COUNT(*),CHECKSUM_AGG(BINARY_CHECKSUM(*)) FROM yj_field
          WHERE panel_code IN ('QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN');
        SELECT panel_code,group_col,head_table,line_table,prefix FROM yj_panel WHERE panel_code='RD_SAMPLE_EXT';
        SELECT label,col_name,place FROM yj_field WHERE panel_code='RD_SAMPLE_EXT' AND (place='detail' OR label=N'单据编号');
        SELECT id,单据编号,asp_user1,asp_time1,asp_user2,asp_time2,asp_cancel,LEN(产品整体规格),LEN(样品数量)
          FROM rd_sample_ext_head WHERE 单据编号 IN ('smm-2026-12-14-03','A-26121401');
        SELECT id,单据编号,asp_user1,asp_time1,asp_user2,asp_time2,asp_cancel,LEN(产品整体规格),LEN(炭棒规格),
          LEN(样品数量),LEN(组装要求),LEN(产品功能),LEN(背景),LEN(性能要求),LEN(配方及工艺要求)
          FROM rd_sample_ext_detail WHERE 单据编号 IN ('smm-2026-12-14-03','A-26121401') ORDER BY id;
        SELECT panel_code,doc_no,shr,pending,pending_by,pending_at,saved,approve_node,canceled,archived,stopped,modify_state
          FROM yj_doc_status WHERE doc_no IN ('smm-2026-12-14-03','A-26121401','IJ-2026-12-0028');
        SELECT panel_code,form_no,action,result,node_no,operator,create_time FROM yj_form_approval
          WHERE form_no IN ('smm-2026-12-14-03','A-26121401','IJ-2026-12-0028')"""))
        log(query(s, db, """SELECT id,user_name,panel_name,action_name,doc_no,created_at FROM yj_usage_log
          WHERE doc_no IN ('smm-2026-12-14-03','A-26121401','IJ-2026-12-0028') ORDER BY id;
        SELECT dh,lb,asp_user1,asp_time1 FROM s_allno WHERE dh IN ('smm-2026-12-14-03','A-26121401');
        SELECT 'file',doc_no,COUNT(*) FROM yj_attachment WHERE panel_code='RD_SAMPLE_EXT'
          AND doc_no IN ('smm-2026-12-14-03','A-26121401') GROUP BY doc_no;
        SELECT 'ann',doc_no,COUNT(*) FROM yj_doc_annotation WHERE panel_code='RD_SAMPLE_EXT'
          AND doc_no IN ('smm-2026-12-14-03','A-26121401') GROUP BY doc_no;
        SELECT COUNT(*) FROM qc_insp WHERE 单据编号='IJ-2026-12-0028' AND ISNULL(asp_cancel,'N')<>'Y';
        SELECT COUNT(*) FROM yj_doc_status s WHERE s.panel_code='QC_INSP' AND pending='Y'
          AND NOT EXISTS(SELECT 1 FROM yj_form_approval a WHERE a.panel_code=s.panel_code AND a.form_no=s.doc_no);
        SELECT script_name FROM yj_schema_log WHERE script_name IN ('migrate-mix-job-weigh-20261214.sql',
           'migrate-finish-bin-20261214.sql','migrate-qc-tc-in-material-20261214.sql')"""))


def run(filename, fn):
    OUT.mkdir(exist_ok=True, parents=True)
    with (OUT / filename).open("w", encoding="utf-8") as fp:
        def log(msg):
            print(msg, file=fp, flush=True)
        try:
            s = server()
            log("CONNECTED")
            fn(s, log)
            log("RESULT: ALL-OK")
        except Exception as err:
            log("RESULT: FAIL-" + type(err).__name__)
            if isinstance(err, RuntimeError) and len(str(err)) < 500:
                log(str(err))
            raise SystemExit(1)


if __name__ == "__main__":
    run("server-check.log", check)
