"""按冻结的核查清单操作服务器正式账套。现场数据及校验回执只留在本机和服务器。"""
from pathlib import Path
import base64
import gzip
import hashlib
import sys
import json
import re

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / "_scratch/stock-doc-clean-20261218"
OLD = ROOT / "_scratch/stock-doc-review-20261217"
sys.path.insert(0, str(ROOT / "tools/archive/_winrm-20261214"))
from _check import server

DEST = r"C:\yinjia\backup"
BAK = DEST + r"\HSDZ_MES_pre_stock1686_20261218_0014.bak"
GUARD = """SET NOCOUNT ON;SET XACT_ABORT ON;SET LOCK_TIMEOUT 7000;
IF DB_NAME()<>'HSDZ_MES' OR @@SERVERNAME NOT LIKE 'ECS-38508784%' THROW 51001,'wrong server or db',1;
"""
BOOT = r"""$ErrorActionPreference='Stop'
$c=New-Object System.Data.SqlClient.SqlConnection 'Server=localhost;Database=HSDZ_MES;Integrated Security=true;Application Name=StockReview1686'
$c.Open()
$q=$c.CreateCommand()
$q.CommandTimeout=150
"""
def ps(stage, script):
    rc, out, err = s.ps("$ErrorActionPreference='Stop'\n" + script)
    (OUT / (stage+".txt")).write_text(out,encoding="utf8")
    if rc:
        (OUT / (stage+".err")).write_text(err[:1600],encoding="utf8")
        raise RuntimeError(stage)

def check():
    ps("check",BOOT+r"""
$q.CommandText="SELECT @@SERVERNAME,DB_NAME(),IS_SRVROLEMEMBER('sysadmin'),GETDATE(),(SELECT SUM(size)/128 FROM sys.database_files),(SELECT COUNT(*) FROM yj_schema_log),(SELECT COUNT(*) FROM dbo.bd_material_out)"
$r=$q.ExecuteReader()
while($r.Read()){($r[0],$r[1],$r[2],$r[3].ToString('s'),$r[4],$r[5],$r[6]) -join '|'}
$c.Dispose()
(Get-PSDrive C).Free
Test-Path 'C:\yinjia\backup'
Get-ScheduledTask -TaskName 'JdySalOrderSync*' | ForEach-Object {
 $t=$_; $i=Get-ScheduledTaskInfo $t
 ($t.TaskName,$t.State,$i.LastRunTime.ToString('s'),$i.LastTaskResult,$i.NextRunTime.ToString('s'),$t.Actions[0].WorkingDirectory) -join '|'
}
Get-ChildItem 'C:\yinjia' -Filter 'sync-core.mjs' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 6 -ExpandProperty FullName
""")

def backup():
    ps("backup",BOOT+rf"""
$file='{BAK}'
if ((Test-Path -LiteralPath $file) -or (Get-PSDrive C).Free -lt 3GB) {{throw 'file or space'}}
$q.CommandText=@'
{GUARD}
BACKUP DATABASE [HSDZ_MES] TO DISK=N'{BAK}' WITH COPY_ONLY,CHECKSUM,INIT;
RESTORE VERIFYONLY FROM DISK=N'{BAK}' WITH CHECKSUM;
'@
[void]$q.ExecuteNonQuery()
$c.Dispose()
'VERIFIED'
(Get-Item $file).Length
(Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash
""")

def transfer(stage, script, data):
    # 同项目 _h5-preview-20261215，长清单通过 WinRM stdin 传输。校验后才执行。
    payload = gzip.compress(data)
    pre = r"""$ErrorActionPreference='Stop'
$buf=New-Object IO.MemoryStream
$gz=New-Object IO.Compression.GzipStream([Console]::OpenStandardInput(),[IO.Compression.CompressionMode]::Decompress)
$gz.CopyTo($buf)
$gz.Dispose()
$raw=$buf.ToArray()
if([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($raw)).Replace('-','') -ne 'HASH'){throw 'hash'}
""".replace("HASH",hashlib.sha256(data).hexdigest())
    encoded = base64.b64encode((pre+script).encode("utf-16le")).decode()
    protocol=s._s.protocol
    shell=protocol.open_shell()
    try:
        cmd=protocol.run_command(shell,"powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",encoded],
                                 console_mode_stdin=False)
        try:
            size=96*1024
            for offset in range(0,len(payload),size):
                protocol.send_command_input(shell,cmd,payload[offset:offset+size],end=offset+size>=len(payload))
            stdout,err,rc=protocol.get_command_output(shell,cmd)
            if rc:
                (OUT/(stage+".err")).write_bytes(err[:2400])
                raise RuntimeError(stage)
            return stdout.decode().strip()
        finally:
            protocol.cleanup_command(shell,cmd)
    finally:
        protocol.close_shell(shell)

def query(stage, sql):
    script=BOOT+r"""
$q.CommandText=[Text.Encoding]::UTF8.GetString($raw)
try {
 $r=$q.ExecuteReader()
 do {
  $b=New-Object IO.MemoryStream
  $zip=New-Object IO.Compression.GzipStream($b,[IO.Compression.CompressionMode]::Compress)
  $has=$false
  while($r.Read()){
   $has=$true
   $bytes=[Text.Encoding]::UTF8.GetBytes($r.GetString(0))
   $zip.Write($bytes,0,$bytes.Length)
  }
  $zip.Dispose()
  if($has){[Convert]::ToBase64String($b.ToArray())}else{'EMPTY'}
 } while($r.NextResult())
} catch {
 'ERROR '+[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($_.Exception.Message))
} finally {$c.Dispose()}
"""
    raw=transfer(stage,script,(GUARD+sql).encode())
    results=[]
    for line in raw.splitlines():
        if line.startswith("ERROR "):
            (OUT/(stage+".err")).write_bytes(base64.b64decode(line[6:]))
            raise RuntimeError(stage)
        results.append([] if line=='EMPTY' else json.loads(gzip.decompress(base64.b64decode(line))))
    if not results:
        raise RuntimeError("No result")
    (OUT/(stage+".json")).write_text(json.dumps(results,ensure_ascii=False),encoding="utf8")
    return results

def inspect():
    ps("app",r"""
$path='C:\yinjia\jdy-sync-server'
foreach($f in 'sync-core.mjs','sync.mjs','init-sync.mjs'){
 (Get-FileHash -LiteralPath (Join-Path $path $f)).Hash
}
(Get-FileHash 'C:\yinjia\app.jar').Hash
([regex]::Match((Invoke-WebRequest http://127.0.0.1:8090/ -UseBasicParsing).Content,'index-[\w-]+\.js')).Value
$cfg=Get-Content -Raw -Encoding UTF8 (Join-Path $path 'config.json')|ConvertFrom-Json
$cfg.database.database
$cfg.sync.types
$cfg.sync.windowDays
Get-Date -Format s
""")
    query("inspect",f"""
    SELECT database_name,backup_finish_date,has_backup_checksums,is_copy_only,backup_set_uuid,is_damaged
    FROM msdb.dbo.backupset b JOIN msdb.dbo.backupmediafamily m ON m.media_set_id=b.media_set_id
    WHERE physical_device_name=N'{BAK}' FOR JSON PATH;
    SELECT compatibility_level,(SELECT COUNT(*) FROM yj_panel) panels,(SELECT COUNT(*) FROM yj_schema_log) migrations,
     (SELECT COUNT(*) FROM inv_cost_ledger) cost,(SELECT COUNT(*) FROM v_stock_movement) movements
     FROM sys.databases WHERE name=DB_NAME() FOR JSON PATH;
    SELECT t.name tbl,c.name col,TYPE_NAME(c.user_type_id) typ FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id
    WHERE SCHEMA_NAME(t.schema_id)='dbo' AND (c.name LIKE N'%单号%' OR c.name LIKE N'%单据%' OR c.name LIKE N'%单编%'
    OR c.name LIKE '%[_]no%' OR c.name like '%[_]code' OR c.name LIKE N'%单id%' OR t.name IN
    ('plang','plang_pc','scjl','yj_doc_batch','yj_message','yj_attachment','yj_doc_modify_log','yj_doc_annotation',
    'inv_cost_ledger','erp_imp_log','wo_pick_doc','bd_stock_close','yj_doc_status','yj_form_approval'))
    ORDER BY t.name,c.column_id FOR JSON PATH;
    SELECT OBJECT_NAME(parent_id) tbl,name,is_disabled FROM sys.triggers WHERE parent_id<>0 FOR JSON PATH;
    SELECT OBJECT_NAME(parent_object_id) tbl,OBJECT_NAME(referenced_object_id) ref,delete_referential_action action FROM sys.foreign_keys FOR JSON PATH;
    SELECT panel_code,head_table,line_table,code_col,date_col FROM yj_panel WHERE panel_code IN
     ('PURCHASE_IN','FINISH_IN','OTHER_IN','SALE_OUT','MATERIAL_OUT','OTHER_OUT') FOR JSON PATH;
    SELECT panel_code,label,col_name FROM yj_field WHERE panel_code IN
     ('PURCHASE_IN','FINISH_IN','OTHER_IN','SALE_OUT','MATERIAL_OUT','OTHER_OUT') AND label IN
     (N'单据编号',N'单据日期',N'ERP单号',N'加工单号',N'工单行号') FOR JSON PATH;
    """)

def scope():
    from _scope import probe
    ps("core",r"""
$f='C:\yinjia\jdy-sync-server\sync-core.mjs'
if((Get-FileHash $f).Hash -ne 'C558306BCC2B00FF0F490372514FB33FCF19229A85E32B437B287107947BEB67'){throw 'core version'}
[Convert]::ToBase64String([IO.File]::ReadAllBytes($f))
""")
    query("scope",probe())

def detail():
    from _scope import init
    query("detail",init()+"""
    SELECT 'plang' t,p.pl_no,p.pl_xc,p.rk_no,p.rk_sl,p.ja,p.asp_cancel FROM plang p JOIN #d d ON p.rk_no=d.no
    UNION ALL SELECT 'plang_pc',p.pl_no,p.pl_xc,p.rk_no,p.rk_sl,p.ja,p.asp_cancel FROM plang_pc p JOIN #d d ON p.rk_no=d.no FOR JSON PATH;
    SELECT d.pc,t.消息码 msg,t.已读 seen,t.asp_cancel soft,COUNT(*) n FROM yj_message t JOIN #d d
    ON t.面板编码=d.pc AND t.单据编号=d.no GROUP BY d.pc,t.消息码,t.已读,t.asp_cancel FOR JSON PATH;
    SELECT o.src,o.单据类型 typ,o.asp_cancel soft,COUNT(*) n FROM outh o JOIN #d d ON o.单据编号=d.no
    GROUP BY o.src,o.单据类型,o.asp_cancel FOR JSON PATH;
    SELECT t.单据类型 typ,t.asp_cancel soft,COUNT(*) n FROM inh t JOIN #d d ON t.单据编号=d.no
    GROUP BY t.单据类型,t.asp_cancel FOR JSON PATH;
    SELECT t.单据编号 no,t.asp_cancel soft,d.flows expected,COUNT(*) n FROM outh t JOIN #d d ON t.单据编号=d.no
    WHERE t.asp_cancel='Y' GROUP BY t.单据编号,t.asp_cancel,d.flows FOR JSON PATH;
    SELECT t.name tbl,c.name col,c.is_nullable FROM sys.tables t JOIN sys.columns c ON t.object_id=c.object_id
    WHERE t.name IN ('plang','plang_pc','scjl') AND c.name IN ('rk_no','ll_no2','post_no','rk_sl') FOR JSON PATH;
    SELECT TOP 10 name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.v_stock_movement') ORDER BY column_id FOR JSON PATH;
    SELECT COUNT(*) n FROM kucun FOR JSON PATH;
    SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.erp_stock_sync_log') FOR JSON PATH;
    SELECT COUNT(*) n FROM dbo.bl_sale_out b JOIN #d d ON b.单据编号=d.no WHERE b.asp_cancel='Y' FOR JSON PATH;
    SELECT SUM(CASE WHEN r.ja='Y' THEN 1 ELSE 0 END) closed,
      SUM(CASE WHEN r.ja='Y' AND ISNULL(r.rk_sl,0)<ISNULL(r.pl_sl,0) THEN 1 ELSE 0 END) shorted
      FROM plang r JOIN #d d ON r.ll_no2=d.no FOR JSON PATH;
    """)

def costcheck():
    from _scope import init
    query("costcheck",init()+"""
    SELECT OBJECT_DEFINITION(OBJECT_ID('dbo.v_stock_movement')) viewSql FOR JSON PATH;
    SELECT src,COUNT(*) n,COUNT(DISTINCT rid) ids,MIN(rid) mi,MAX(rid) ma,MAX(重算时间) ts FROM inv_cost_ledger GROUP BY src FOR JSON PATH;
    SELECT src,COUNT(*) n,COUNT(DISTINCT rid) ids,MIN(rid) mi,MAX(rid) ma FROM v_stock_movement GROUP BY src FOR JSON PATH;
    SELECT m.src,COUNT(*) n,COUNT(c.rid) hits FROM v_stock_movement m JOIN #d d ON m.单据编号=d.no AND m.src=d.src
     LEFT JOIN inv_cost_ledger c ON c.src=m.src AND c.rid=m.rid GROUP BY m.src FOR JSON PATH;
    SELECT COUNT(*) n FROM (SELECT src,rid FROM inv_cost_ledger EXCEPT SELECT src,rid FROM v_stock_movement) t FOR JSON PATH;
    SELECT COUNT(*) n FROM (SELECT src,rid FROM v_stock_movement EXCEPT SELECT src,rid FROM inv_cost_ledger) t FOR JSON PATH;
    SELECT COUNT(*) n FROM #d d JOIN yj_doc_status s ON d.no=s.doc_no AND d.pc=s.panel_code FOR JSON PATH;
    SELECT name,is_unique FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.inv_cost_ledger') FOR JSON PATH;
    """)

def keys():
    query("keys","""
    SELECT c.name col,i.key_ordinal ord FROM sys.index_columns i JOIN sys.columns c
    ON c.object_id=i.object_id AND i.column_id=c.column_id JOIN sys.indexes x
    ON x.object_id=i.object_id AND x.index_id=i.index_id WHERE x.name='PK_inv_cost_ledger' ORDER BY i.key_ordinal FOR JSON PATH;
    SELECT src,rid,单据编号,仓库键,存货编码,批号 FROM v_stock_movement WHERE src=6 AND rid IN
     (SELECT rid FROM v_stock_movement WHERE src=6 GROUP BY rid HAVING COUNT(*)>1) ORDER BY rid FOR JSON PATH;
    SELECT p.pl_no,p.pl_xc,p.ja,p.pl_sl,p.rk_sl,p.rk_no,p.ll_no2,p.asp_cancel FROM plang p
     JOIN bd_material_out h ON p.ll_no2=h.单据编号 AND h.asp_user1='wo-pick-20261018'
     WHERE p.ja='Y' AND ISNULL(p.rk_sl,0)<ISNULL(p.pl_sl,0) FOR JSON PATH;
    """)

def dryrun():
    from _cleanup import change
    query("dryrun",change())

def audit():
    from _cleanup import init,heads,residual,audit as counts
    query("audit",init()+heads()+residual()+counts())

def precommit():
    from _sync import build,sha,PREFIX,OLDCORE
    core,ids=build()
    ps("precommit",PREFIX+rf"""
if((Get-FileHash $live).Hash -ne '{sha(core)}' -or (Get-FileHash $list).Hash -ne '{sha(ids)}' -or
 (Get-FileHash $old).Hash -ne '{OLDCORE}'){{throw 'sync check'}}
if((Get-FileHash '{BAK}').Hash -ne '9D0D23A5F4E86D2A4627B0ADD4522FF91406C68A39C1195EE9D6F034ED2D66E5'){{throw 'backup check'}}
& node --input-type=module -e "import {{excludedSaleOutIds as f}} from './sync-core.mjs';if(f('HSDZ_MES','SALE_OUT').size!==401)process.exit(1)"
if($LASTEXITCODE){{throw 'sync check'}}
'READY'
""")
    if (OUT/"precommit.txt").read_text().strip()!="READY":
        raise RuntimeError("missing receipt")

def install():
    from _sync import install as apply_sync
    apply_sync(transfer)

def apply_cleanup():
    from _cleanup import change
    if sys.argv[2:]!=["HSDZ_MES-1686-20261218"] or (OUT/"commit.json").exists():
        raise ValueError("single-use only")
    precommit()
    sql=change(commit=True)
    receipt=json.loads((OUT/"dryrun.json").read_text(encoding="utf8"))
    if receipt[0][0]["newCost"]!=824 or receipt[-1][0]["openTransactions"]!=0:
        raise RuntimeError("dry run required")
    gate=f"""IF NOT EXISTS(SELECT 1 FROM msdb.dbo.backupset b
      JOIN msdb.dbo.backupmediafamily m ON m.media_set_id=b.media_set_id
      WHERE database_name=DB_NAME() AND m.physical_device_name=N'{BAK}'
      AND backup_set_uuid='D196E0C1-2338-4BF3-A4D7-28E16B2D0FB4'
      AND has_backup_checksums=1 AND is_copy_only=1 AND is_damaged=0 AND b.type='D')
       THROW 51019,'backup missing',1;
    """
    query("commit",gate+sql)

def archive():
    """独立恢复的单号索引放在备份旁，不含人员、金额和令牌。"""
    from _scope import manifest
    docs=sorted([[r[0],r[1],r[2],r[4]] for r in manifest() if r[5]])
    assert len(docs)==1686
    data=json.dumps({"backup":BAK,"columns":["panel_code","单据编号","id","分组"],"rows":docs},
                    ensure_ascii=False,indent=1).encode("utf8")
    path=BAK.replace(".bak",".scope.json")
    script=rf"""
$file='{path}'
if(Test-Path -LiteralPath $file){{throw 'scope file already exists'}}
$fd=[IO.File]::Open($file,'CreateNew','Write','None')
try{{$fd.Write($raw,0,$raw.Length)}}finally{{$fd.Dispose()}}
(Get-FileHash -LiteralPath $file).Hash
(Get-FileHash -LiteralPath '{BAK}').Hash
"""
    result=transfer("archive",script,data)
    (OUT/"archive.txt").write_text(result,encoding="utf8")
    assert result.splitlines()[0].lower()==hashlib.sha256(data).hexdigest()

def verify():
    from _cleanup import init,heads,residual,audit as counts
    from _sync import PREFIX
    ps("post",PREFIX+r"""
(Get-FileHash $live).Hash
(Get-FileHash $list).Hash
(Get-FileHash 'C:\yinjia\app.jar').Hash
([regex]::Match((Invoke-WebRequest http://127.0.0.1:8090/ -UseBasicParsing).Content,'index-[\w-]+\.js')).Value
$t=Get-ScheduledTask -TaskName 'JdySalOrderSync'
$i=Get-ScheduledTaskInfo $t
($t.State,$i.LastRunTime.ToString('s'),$i.LastTaskResult,$i.NextRunTime.ToString('s')) -join '|'
Get-ChildItem -LiteralPath (Join-Path $dir 'logs') -Filter 'sync-*.log' | Sort-Object LastWriteTime -Descending |
 Select-Object -First 1 | ForEach-Object {
   $_.Name
   $log=Get-Content -LiteralPath $_.FullName -Tail 350 -Encoding utf8
   $log | Where-Object {
     $_ -match '全部完成:新增|【销售出库单】共 \d+ 条|【销售出库单】完成:新增|【销售出库单】按正式库清理清单'
   } | Select-Object -Last 6 | ForEach-Object {[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($_))}
   $log | ForEach-Object {
     if($_ -match '^\[(.{19})\] ✗ 【([^】]{1,18})】.*处理失败'){
       [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('FAIL '+$Matches[1]+' '+$Matches[2]))
     }
   } | Select-Object -Last 4
 }
Get-Date -Format s
""")
    sql=init()+heads()+residual()+counts()+"""
    SELECT COUNT(*) protectedSales FROM #scope s JOIN bd_sale_out t
      ON s.no=t.单据编号 AND s.hid=t.id AND s.ext=t.外部数据ID
      WHERE s.kind=N'金蝶同步' AND t.asp_user1='jdy-sync' AND t.是否已转ERP=N'是' FOR JSON PATH;
    SELECT COUNT(*) oldSales FROM #d d JOIN bd_sale_out t
      ON d.no=t.单据编号 OR d.ext=t.外部数据ID WHERE d.src=5 AND d.ext<>'' FOR JSON PATH;
    SELECT COUNT(*) drafts FROM #scope s JOIN yj_doc_status t ON s.no=t.doc_no AND s.pc=t.panel_code
      WHERE s.kind=N'待核草稿' AND ISNULL(t.shr,'')='' AND t.canceled='N' AND t.pending='N' FOR JSON PATH;
    SELECT COUNT(*) unmatched FROM (SELECT src,rid,存货编码,批号 FROM v_stock_movement
      EXCEPT SELECT src,rid,存货编码,批号 FROM inv_cost_ledger) a FOR JSON PATH;
    SELECT CASE WHEN v.单据编号='LL-2026-12-0005' THEN 'mobile' ELSE 'added' END kind,
      v.asp_user1,v.asp_cancel FROM bd_material_out v WHERE v.单据编号='LL-2026-12-0005' FOR JSON PATH;
    SELECT h.pc,COUNT(*) added FROM #heads h LEFT JOIN #scope s ON s.pc=h.pc AND h.no=s.no
       WHERE s.no IS NULL AND ISNULL(h.soft,'N')<>'Y' AND ISNULL(h.canceled,'N')<>'Y' GROUP BY h.pc FOR JSON PATH;
    """
    data=query("verify",sql)
    assert not data[2] and all(x["present"]==0 if x["kind"] not in ("金蝶同步","业务关联","待核草稿")
                               else x["active"]==x["planned"] for x in data[0])
    assert data[5:9]==[[{"protectedSales":5450}],[{"oldSales":0}],[{"drafts":5}],[{"unmatched":0}]]

if __name__=="__main__":
    OUT.mkdir(parents=True,exist_ok=True)
    s=server()
    {"check":check,"backup":backup,"inspect":inspect,"scope":scope,"detail":detail,
     "dryrun":dryrun,"audit":audit,"costcheck":costcheck,"keys":keys,
     "install":install,"apply":apply_cleanup,"verify":verify,"archive":archive}[sys.argv[1]]()
