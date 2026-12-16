"""仅在无网络、无挂载的一次性 SQL Server 中重放两次，核对原记录、主键和索引。"""
import json
import os
import re
import subprocess
from _stage160 import SQL, stage, materialize, require

docker = ['docker','--context','default']
name = os.environ['WORKSHOP_TEST_CONTAINER']
require(re.fullmatch('yinjia-workshop-verify-[a-f0-9]+',name), 'name')
container = json.loads(subprocess.check_output(docker + ['inspect',name]))[0]
require(container['HostConfig']['NetworkMode']=='none' and not container['Mounts']
        and container['Config']['Labels'].get('yinjia.test')=='workshop','disposable')
materialize()
scripts = [(stage.ROOT/'tools'/n).read_bytes() for n in SQL]
prepare=b"""SET NOCOUNT ON;
CREATE TABLE dbo.qc_line_patrol_head (id int PRIMARY KEY, asp_user1 nvarchar(50));
INSERT dbo.qc_line_patrol_head VALUES(1,'old');
"""
sample=b"""INSERT dbo.wo_report_request(username,request_id,doc_no) VALUES ('u',NEWID(),'keep');
UPDATE dbo.qc_line_patrol_head SET mobile_request_id=NEWID() WHERE id=1;"""
verify=b"""IF (SELECT COUNT(*) FROM dbo.wo_report_request WHERE doc_no='keep')<>1 THROW 51000,'receipt',1;
IF (SELECT COUNT(*) FROM dbo.qc_line_patrol_head WHERE id=1 AND mobile_request_id IS NOT NULL)<>1 THROW 51000,'patrol',1;
IF (SELECT COUNT(*) FROM sys.extended_properties WHERE major_id=OBJECT_ID('dbo.wo_report_request') AND name='MS_Description')<>10 THROW 51000,'comments',1;
IF (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.wo_report_request'))<>9 THROW 51000,'columns',1;
IF (SELECT COUNT(*) FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.qc_line_patrol_head') AND is_unique=1 AND has_filter=1 AND is_disabled=0)<>1 THROW 51000,'index',1;
PRINT 'PASS 2 migrations x 2, receipt and patrol retained';"""
data=b'\nGO\n'.join([prepare,*scripts,sample,*scripts,verify,b''])
cmd='export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"; exec /opt/mssql-tools18/bin/sqlcmd -C -S tcp:127.0.0.1,1433 -U sa -d tempdb -b -I -f 65001'
subprocess.run(docker+['exec','-i',container['Id'],'sh','-c',cmd],input=data,check=True)
