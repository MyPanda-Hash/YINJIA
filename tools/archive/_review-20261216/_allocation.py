"""Run against the disposable network-isolated SQL Server container only."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import re
import subprocess

root = Path(__file__).resolve().parents[3]
import os
name = os.environ['WORKSHOP_TEST_CONTAINER']
if not re.fullmatch('yinjia-workshop-verify-[a-f0-9]+',name): raise ValueError('isolated test container required')
docker = ['docker', '--context', 'default']
inspect = json.loads(subprocess.check_output(docker + ['inspect', name]))[0]
if inspect['HostConfig']['NetworkMode'] != 'none' or inspect['Mounts'] or inspect['Config']['Labels'].get('yinjia.test') != 'workshop':
    raise RuntimeError('requires a disposable workshop container without network or mounts')
command = 'export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"; c=/opt/mssql-tools18/bin/sqlcmd; [ -x "$c" ] || c=/opt/mssql-tools/bin/sqlcmd; exec "$c" -C -S tcp:127.0.0.1,1433 -U sa -d tempdb -b -h -1 -W -f 65001'
def sql(statement):
    run = subprocess.run(docker + ['exec','-i',name,'sh','-c',command], input=('SET NOCOUNT ON; SET XACT_ABORT ON;\n'+statement+'\nGO\n').encode(), stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if run.returncode: raise RuntimeError(run.stdout.decode(errors='replace'))
    return run.stdout.decode().strip()

sql("CREATE DATABASE workshop_approval COLLATE Chinese_PRC_CI_AS;")
sql("ALTER DATABASE workshop_approval SET COMPATIBILITY_LEVEL=100;")
command = command.replace('-d tempdb ', '-d workshop_approval ')
assert sql("SELECT compatibility_level FROM sys.databases WHERE name=DB_NAME()") == '100'
print("Disposable SQL Server, compatibility level 100")
service = next((root/'backend/src').rglob('ButtonService.java')).read_text('utf8')
allocation = service.split('private String allocateApprovalNumber',1)[1].split('Integer.class',1)[0].split('jdbc.queryForObject(',1)[1]
query = ''.join(re.findall(r'"([^"]*)"',allocation)).replace('?', '@prefix')
sql("CREATE TABLE dbo.yj_panel(panel_code nvarchar(80) PRIMARY KEY);"
    "CREATE TABLE rd_approval(单据编号 int IDENTITY PRIMARY KEY,文档编号 nvarchar(100) NOT NULL);")
lock_body=service.split('private void lockApprovalNumbers()',1)[1].split('Integer.class',1)[0]
lock_sql=''.join(re.findall(r'"([^"]*)"',lock_body))
assert lock_sql.endswith(' SELECT @rc;') and 'sp_getapplock' in lock_sql
lock_sql=lock_sql.removesuffix(' SELECT @rc;') + " IF @rc<0 THROW 51001,'approval lock failed',1;"
def issue(prefix, draft=None):
    return sql(f"""BEGIN TRAN; {lock_sql} DECLARE @row nvarchar(100); DECLARE @prefix nvarchar(90)=N'{prefix}';
{("SELECT @row=文档编号 FROM rd_approval WITH (UPDLOCK,HOLDLOCK) WHERE 单据编号=" + str(draft) + ";") if draft else ""}
DECLARE @n int=1+({query});
IF @n>99 THROW 51001,'daily sequence exhausted',1;
DECLARE @number nvarchar(100)=@prefix+RIGHT('0'+CAST(@n AS varchar(3)),2);
{("UPDATE rd_approval SET 文档编号=@number WHERE 单据编号="+str(draft)) if draft else "INSERT rd_approval(文档编号) VALUES(@number)"}; COMMIT; SELECT @number;""")
prefix='C-9520261214'
sql("INSERT rd_approval VALUES(N'legacy'),(N'C-9520261214');")
with ThreadPoolExecutor(max_workers=8) as pool:
    numbers=list(pool.map(issue,[prefix]*12))
assert sorted(numbers)==[prefix+f'{n:02}' for n in range(1,13)], numbers
assert issue('B-8520261214')=='B-852026121401'
assert issue('C-9520261215')=='C-952026121501'
sql("INSERT rd_approval VALUES(N'C-952026121499');")
try: issue(prefix)
except RuntimeError as exc: assert 'daily sequence exhausted' in str(exc)
else: raise AssertionError('expected exhaustion')
assert sql("SELECT COUNT(*) FROM rd_approval WHERE 文档编号='legacy'")=='1'
print('Concurrent allocation 01..12, independent customer/date, exhaustion and legacy preservation passed.')

drafts=[int(sql("INSERT rd_approval VALUES(N''); SELECT SCOPE_IDENTITY()")) for _ in range(4)]
with ThreadPoolExecutor(max_workers=4) as pool:
    values=list(pool.map(lambda doc:issue('D-120261215',doc),drafts))
assert len(set(values))==4
print('Concurrent first save of four existing drafts passed.')

# Exercise the actual SQL Server request-key lock with eight simultaneous retries.
sql((root/'tools/migrate-wo-report-request.sql').read_text('utf8'))
token=sql('SELECT NEWID()')
def submit(_):
    return sql(f'''BEGIN TRAN; DECLARE @no nvarchar(100);
    SELECT @no=doc_no FROM wo_report_request WITH (UPDLOCK,HOLDLOCK)
      WHERE username='worker' AND request_id='{token}';
    IF @no IS NULL BEGIN SET @no=CONVERT(nvarchar(100),NEWID());
      INSERT wo_report_request(username,request_id,doc_no) VALUES('worker','{token}',@no); END;
    COMMIT; SELECT @no;''')
with ThreadPoolExecutor(max_workers=8) as pool:
    receipts=list(pool.map(submit,range(8)))
assert len(set(receipts))==1
print('Eight concurrent retries returned the same SQL Server receipt.')
