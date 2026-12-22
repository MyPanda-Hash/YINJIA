"""核查验收时自动生成的两张空白立项草稿。复用项目的测试账套取证工具。"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'tools/archive/_winrm-20261214'))
from _check import server, query

OUT = ROOT / '_scratch/ego-all162-20261217-0925'
DB = 'HSDZ_MES_TEST'
GUARD = """IF DB_NAME()<>N'HSDZ_MES_TEST' THROW 51000,'wrong db',1;
SET LOCK_TIMEOUT 5000;
DECLARE @p varchar(24)='RD_APPROVAL', @a nvarchar(32)=N'LXA-2026-12-0003', @b nvarchar(32)=N'LXA-2026-12-0004';"""
OBSERVE = """
SELECT a.单据编号,CONVERT(varchar(23),a.asp_time1,121),
CASE WHEN a.asp_user1='admin' THEN 1 ELSE 0 END,
CASE WHEN ISNULL(a.文档编号,'')='' AND ISNULL(a.项目名称,'')='' AND ISNULL(a.客户编号,'')='' AND ISNULL(a.立项背景,'')='' THEN 1 ELSE 0 END,
s.saved,s.pending,s.canceled,(SELECT BINARY_CHECKSUM(*) FROM dbo.rd_approval WHERE 单据编号=a.单据编号),
(SELECT BINARY_CHECKSUM(*) FROM dbo.yj_doc_status WHERE doc_no=a.单据编号 AND panel_code=@p)
FROM dbo.rd_approval a JOIN dbo.yj_doc_status s ON a.单据编号=s.doc_no AND s.panel_code=@p
WHERE a.单据编号 IN (@a,@b) ORDER BY a.单据编号;
SELECT (SELECT COUNT(*) FROM rd_approval_detail WHERE 单据编号 IN (@a,@b)),
 (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=@p AND form_no IN (@a,@b)),
 (SELECT COUNT(*) FROM yj_attachment WHERE panel_code=@p AND doc_no IN (@a,@b)),
 (SELECT COUNT(*) FROM yj_doc_annotation WHERE panel_code=@p AND doc_no IN (@a,@b)),
 (SELECT COUNT(*) FROM yj_doc_modify_log WHERE panel_code=@p AND doc_no IN (@a,@b)),
 (SELECT COUNT(*) FROM yj_message WHERE 面板编码=@p AND 单据编号 IN (@a,@b)),
 (SELECT COUNT(*) FROM form_flow_link WHERE (source_panel_code=@p AND source_form_no IN (@a,@b))
 OR (target_panel_code=@p AND target_form_no IN (@a,@b))),
 (SELECT COUNT(*) FROM rd_plan WHERE 文档编号 IN (@a,@b)),
 (SELECT COUNT(*) FROM rd_progress_detail WHERE 项目编号 IN (@a,@b));"""

# 仅针对 09:38:36 这一轮。核对时刻、空白字段和两张表的全行校验值。
MATCH = """
EXISTS(SELECT 1 FROM dbo.rd_approval a JOIN dbo.yj_doc_status s ON a.单据编号=s.doc_no
 WHERE a.单据编号=@n AND s.panel_code=@p AND s.saved='N' AND s.pending='N' AND s.canceled='N'
 AND a.asp_user1='admin' AND CONVERT(varchar(23),a.asp_time1,121)=@stamp
 AND COALESCE(NULLIF(a.文档编号,N''),NULLIF(a.客户编号,N''),NULLIF(a.客户名,N''),NULLIF(a.项目名称,N''),
    NULLIF(a.立项背景,N''),NULLIF(a.机型及应用位置,N''),NULLIF(a.滤芯炭棒规格或结构,N''),
    NULLIF(a.项目开发目标,N''),NULLIF(a.项目输出,N''),NULLIF(a.开发周期要求,N''),NULLIF(a.其它要求,N''),
    NULLIF(a.备注,N''),NULLIF(a.附件1,N'')) IS NULL)
 AND (SELECT BINARY_CHECKSUM(*) FROM rd_approval WHERE 单据编号=@n)=@ha
 AND (SELECT BINARY_CHECKSUM(*) FROM yj_doc_status WHERE panel_code=@p AND doc_no=@n)=@hs
"""
TEST_IDS = """
DECLARE @n nvarchar(32), @stamp varchar(23), @ha int, @hs int;
SELECT @n=@a,@stamp='2026-12-17 09:38:36.819',@ha=1376548022,@hs=1239021334;
IF NOT ({0}) THROW 51000,'first check',1;
SELECT @n=@b,@stamp='2026-12-17 09:38:36.848',@ha=-1618787146,@hs=1222539030;
IF NOT ({0}) THROW 51000,'second check',1;
""".format(MATCH)
RESIDUAL = """
SELECT (SELECT COUNT(*) FROM rd_approval WHERE 单据编号 IN (@a,@b)),
 (SELECT COUNT(*) FROM rd_approval_detail WHERE 单据编号 IN (@a,@b)),
 (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=@p AND doc_no IN (@a,@b)),
 (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=@p AND form_no IN (@a,@b));"""
LINKS = OBSERVE.split('SELECT (SELECT COUNT(*) FROM rd_approval_detail')[1]
LINKS = '(SELECT COUNT(*) FROM rd_approval_detail ' + LINKS.strip().rstrip(';')
LINKS = LINKS.replace('),\n (SELECT', ')+\n (SELECT')
CLEAN = """
SET XACT_ABORT ON;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRAN;
IF DB_NAME()<>'HSDZ_MES_TEST' OR CONVERT(date,GETDATE())<>'20261217' THROW 51000,'scope',1;
IF """ + LINKS + """<>0 THROW 51000,'linked',1;
DELETE FROM dbo.yj_doc_status WHERE DB_NAME()='HSDZ_MES_TEST' AND panel_code=@p
 AND saved='N' AND pending='N' AND canceled='N'
 AND ((doc_no=@a AND BINARY_CHECKSUM(*)=1239021334) OR (doc_no=@b AND BINARY_CHECKSUM(*)=1222539030));
IF @@ROWCOUNT<>2 THROW 51000,'status',1;
DELETE FROM dbo.rd_approval WHERE DB_NAME()='HSDZ_MES_TEST' AND asp_user1='admin'
 AND COALESCE(NULLIF(客户编号,''),NULLIF(文档编号,''),NULLIF(项目名称,''),NULLIF(立项背景,'')) IS NULL
 AND ((单据编号=@a AND CONVERT(varchar(23),asp_time1,121)='2026-12-17 09:38:36.819' AND BINARY_CHECKSUM(*)=1376548022)
 OR (单据编号=@b AND CONVERT(varchar(23),asp_time1,121)='2026-12-17 09:38:36.848' AND BINARY_CHECKSUM(*)=-1618787146));
IF @@ROWCOUNT<>2 THROW 51000,'draft',1;
COMMIT;
SELECT DB_NAME(),2,0,2,0;"""
# 先执行等价的只读计数，确认两个窄条件各自只命中两行。
CHECK_SCOPE = CLEAN[CLEAN.index("IF DB_NAME()"):CLEAN.index("COMMIT;")].replace(
    "DELETE FROM dbo.", "SELECT COUNT(*) FROM dbo."
).replace("IF @@ROWCOUNT<>2 THROW 51000,'status',1;", "").replace(
    "IF @@ROWCOUNT<>2 THROW 51000,'draft',1;", "")

def audit(s,log):
    sys.path.insert(0,str(ROOT / 'tools/archive/_release-162-20261217'))
    from _release import state, DBS
    print('App hash',s.ps(r"(Get-FileHash -Algorithm SHA256 -LiteralPath C:\yinjia\app.jar).Hash",check=True)[1],file=log,flush=True)
    for db in DBS:
        state(s, db, lambda line:print(line,file=log,flush=True))
    print('PASS',file=log)


def check_blank(s,log):
    flags = """
    SELECT a.单据编号,CONVERT(varchar(23),a.asp_time1,121),
    CASE WHEN a.asp_user1='admin' THEN 1 ELSE 0 END,s.saved,s.pending,s.canceled,
    """ + ','.join("ISNULL(LEN(a.["+k+"]),0)" for k in
          "文档编号 客户编号 客户名 项目名称 立项背景 机型及应用位置 滤芯炭棒规格或结构 项目开发目标 项目输出 开发周期要求 其它要求 备注 附件1".split()) + """
    FROM rd_approval a JOIN yj_doc_status s ON a.单据编号=s.doc_no AND s.panel_code=@p
    WHERE a.单据编号 IN (@a,@b);"""
    print(query(s,DB,GUARD+OBSERVE),file=log,flush=True)
    print(query(s,DB,GUARD+flags),file=log,flush=True)
    print(query(s,DB,GUARD+TEST_IDS.replace("THROW 51000,'first check',1", "SELECT 'first mismatch'").replace("THROW 51000,'second check',1", "SELECT 'second mismatch'")+"SELECT 'observed';"),file=log,flush=True)

def main():
    mode = sys.argv[1]
    if mode == 'withdraw':
        raise SystemExit('本轮测试草稿已清理。归档版仅保留原清理逻辑供审阅，禁止重放。')
    if mode not in ('check','scope','withdraw','final','audit','blank'):
        raise ValueError('invalid mode')
    with (OUT / ('draft-' + mode + '.txt')).open('x', encoding='utf-8') as log:
        s = server()
        if mode == 'audit':
            return audit(s, log)
        if mode == 'blank':
            return check_blank(s, log)
        if mode == 'final':
            print(query(s, DB, GUARD + RESIDUAL),file=log)
            return
        print('Checking scoped timestamps',file=log,flush=True)
        print(query(s,DB,GUARD+TEST_IDS+"SELECT 'Rows matched';"),file=log,flush=True)
        observed = query(s, DB, GUARD + OBSERVE).strip()
        print(observed,file=log,flush=True)
        if observed.splitlines() != (OUT / 'draft-review.txt').read_text(encoding='utf-8').splitlines():
            raise ValueError('changed')
        if not observed.endswith('0|0|0|0|0|0|0|0|0'):
            raise ValueError('linked')
        print('Two unsaved blank test placeholders. Row checksums and timestamps match. No links.',file=log,flush=True)
        if mode in ('scope','withdraw'):
            counts = query(s,DB,GUARD+CHECK_SCOPE).strip().splitlines()
            print('Targets', counts, file=log, flush=True)
            if counts != ['2','2']:
                raise ValueError('mismatch')
        if mode == 'withdraw':
            if not (OUT / 'draft-check.txt').read_text(encoding='utf-8').strip().endswith('No links.'):
                raise ValueError('verify first')
            print(query(s, DB, GUARD + CLEAN),file=log)
            print('Residual: ' + query(s, DB, GUARD + RESIDUAL),file=log)

if __name__ == '__main__':
    main()
