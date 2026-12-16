"""第 160 次增量。沿用 #154 的 WinRM 连接、远端拉取构建、双库备份和登录验收。"""
import argparse
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'tools/archive/_winrm-20261214'))
from _check import DBS, check, deploy_src, query, server
import _stage as stage
import _go as go
from _stage import require, jar_info, sql_hashes

SHA = "00518dbc16d4cfa54d9ea1fe8a1a3fa3e387e08a"
OLD = "912AA29E7076576A1D303A12F0BE1C7CADA64E237B65CB38B9996DEE7508F6D8"
ENTRY = "assets/index-FEnOVBW6.js"
OUT = ROOT / "_scratch/release-160"
SQL = {
    "migrate-wo-report-request.sql": "04c319250835a662173eef1111701712bb9cf6d3dc58271f7e69d023a92db85a",
    "migrate-qc-line-patrol-retry-20261216.sql": "961f97d48b4d75747e4324cc254f7a8d42ff96b2f7e783b17567a6b794b812f6",
}
FOUR = """SELECT COUNT(*),CHECKSUM_AGG(BINARY_CHECKSUM(*)) FROM yj_field
    WHERE panel_code IN ('QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN')"""
NAMES = ','.join("'" + n + "'" for n in SQL)
for module in (stage, go):
    module.OLD, module.SHA, module.SCRIPTS, module.OUT = OLD, SHA, tuple(SQL), OUT
# Windows 工作副本可能为 CRLF。校验、迁移及登记只使用原始 Git 字节。
go.ROOT = stage.ROOT = OUT / 'source'
go.digest = stage.digest

def materialize():
    dest = stage.ROOT / 'tools'
    dest.mkdir(parents=True, exist_ok=True)
    for name in SQL:
        data = subprocess.check_output(['git','-C',str(ROOT),'show',SHA+':tools/'+name])
        (dest / name).write_bytes(data)
        require(stage.digest(name) == SQL[name], 'git-sql')
    manifest = (ROOT / 'tools/db-migrations.txt').read_text('utf-8-sig').splitlines()
    require(tuple(n for n in manifest if n in SQL) == tuple(SQL), 'manifest')

def before(s, log):
    rows = []
    check(s, rows.append)
    for line in rows:
        if re.match(r'^(jar|chunk|built|ledger|1\||2026-)', line):
            log(line)
    data = '\n'.join(rows)
    require(OLD in data and ENTRY in data and 'Running' in data, 'app-changed')
    require(data.count('1|981|178|') == 2, 'db-changed')
    require(s.cfg['repo']['owner']=='MyPanda-Hash' and s.cfg['repo']['name']=='YINJIA', 'repo')
    four=[]
    for db in DBS:
        facts=query(s, db, f"""SELECT (SELECT COUNT(*) FROM yj_schema_log WHERE script_name IN ({NAMES})),
            (SELECT COUNT(*) FROM sys.tables WHERE name='wo_report_request'),
            (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_line_patrol_head') AND name='asp_user1'),
            (SELECT COUNT(*) FROM sys.triggers WHERE parent_id=OBJECT_ID('dbo.yj_attachment') AND is_disabled=0),
            (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_line_patrol_head') AND name IN ('mobile_request_id','mobile_payload_hash')),
            (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.yj_form_approval') AND name='self_audit')""")
        log('PRE '+db+' '+facts)
        require(facts=='0|0|1|0|0|1','schema')
        value = query(s,db,FOUR)
        log('FOUR '+db+' '+value)
        require(value.startswith('342|'),'fourdoc')
        four.append(value)
    log('RESULT: CHECK-OK')
    return four

def build(log):
    s = server()
    before(s,log)
    work = stage.BASE + time.strftime(r"\p%m%d%H%M%S")
    log("WORK " + work)
    require(not s.exists(work),'stage-exists')
    mvn = deploy_src.ensure_maven(s,stage.BASE)
    log('FETCH '+SHA)
    src = deploy_src.fetch_source(s,s.cfg,work,SHA)
    require(src==work+'\\_src\\YINJIA-'+SHA,'ref')
    sql_hashes(s,src)
    log('SHA256-OK 2/2')
    jar=deploy_src.build_jar(s,src,mvn,work)
    info=jar_info(s,jar)
    log('ARTIFACT '+' '.join(info))
    require(info[0]!=ENTRY,'entry')
    log('RESULT: STAGE-OK')

def run(phase, action):
    materialize()
    with (OUT/(phase+'.log')).open('x',encoding='utf8') as fp:
        def log(row):
            print(time.strftime('%H:%M:%S'),row,file=fp,flush=True)
        try:
            action(log)
        except Exception as exc:
            reason=str(exc)
            codes=re.findall(r'(?:SRC|MAVEN|FRONTEND|BUILD|NO-JAR)[A-Z-]+',reason)
            log('RESULT: FAIL-'+(reason if re.fullmatch('[a-z0-9-]+',reason) else type(exc).__name__+' '+','.join(codes)))
            raise SystemExit(1)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--ref',required=True,choices=[SHA])
    parser.parse_args()
    run('stage',build)
