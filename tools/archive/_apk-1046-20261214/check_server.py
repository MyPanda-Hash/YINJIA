"""通过工作区密码库调用。只读核对 1.0.46 所需的应用类、迁移和关键数据库对象。"""
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SCRATCH = ROOT / "_scratch"
REPORT = SCRATCH / "apk-1046-20261214" / "server.json"

CHECK = r"""
$ErrorActionPreference = 'Stop'
if ($env:COMPUTERNAME -ne 'ecs-38508784') { throw 'Unexpected server' }
$jar = 'C:\yinjia\app.jar'
$result = [ordered]@{ time=(Get-Date -Format o); sha256=(Get-FileHash $jar -Algorithm SHA256).Hash }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($jar)
try {
    $root = 'BOOT-INF/classes/'
    $result.entry = @($zip.Entries | Where-Object FullName -match '^BOOT-INF/classes/static/assets/index-[\w-]+\.js$' | ForEach-Object Name)
    foreach ($name in 'controller/FinishLabelController','controller/FrameLabelController','controller/WoBomSheetController','service/MixWeigh','service/WoPickDemandService') {
        $result[$name] = $null -ne $zip.GetEntry($root+'com/yinjia/mes/'+$name+'.class')
    }
    $reader = [IO.StreamReader]::new($zip.GetEntry($root+'com/yinjia/mes/controller/MobilePickController.class').Open(),[Text.Encoding]::ASCII)
    try { $result.pickReopen = $reader.ReadToEnd().Contains('/reopen') } finally { $reader.Dispose() }
} finally { $zip.Dispose() }
foreach ($db in 'HSDZ_MES','HSDZ_MES_TEST') {
    $cn = [Data.SqlClient.SqlConnection]::new("Server=localhost;Database=$db;Integrated Security=True;ApplicationIntent=ReadOnly;Connect Timeout=10")
    try {
        $cn.Open()
        $cmd = $cn.CreateCommand()
        $cmd.CommandTimeout = 15
        $cmd.CommandText = @'
SELECT (SELECT COUNT(*) FROM dbo.yj_schema_log) AS logCount,
 (SELECT COUNT(*) FROM dbo.yj_role_panel WHERE panel_code='WO_BOM_SHEET' AND perms LIKE '%print%') AS bomRoles,
 (SELECT COUNT(*) FROM dbo.yj_translation WHERE scope='panel' AND ref_key=N'工单物料表' AND locale='en') AS bomEn,
 (SELECT COUNT(*) FROM sys.tables WHERE schema_id=SCHEMA_ID('dbo') AND name IN ('wo_mix_job_head','wo_mix_job_detail','wo_mix_weigh')) AS mixTables,
 IIF(COL_LENGTH('dbo.wo_mixing_list',N'配方比例快照') IS NOT NULL AND COL_LENGTH('dbo.wo_mixing_list',N'重量单位') IS NOT NULL,1,0) AS mixColumns,
 IIF(COL_LENGTH('dbo.wo_carb_batch',N'配料批次号') IS NOT NULL AND COL_LENGTH('dbo.wo_frame_label',N'请求号') IS NOT NULL,1,0) AS frameColumns,
 IIF(COL_LENGTH('dbo.wo_finish_label_head',N'请求号') IS NOT NULL AND COL_LENGTH('dbo.wo_finish_label_detail',N'箱码') IS NOT NULL,1,0) AS finishColumns;
SELECT script_name,content_hash FROM dbo.yj_schema_log WHERE script_name IN
 ('migrate-wo-pick-stale-qty-20261211.sql','migrate-wo-bom-sheet-20261211.sql',
  'migrate-mix-job-weigh-20261214.sql','migrate-wo-frame-label-20261214.sql','migrate-wo-finish-label-20261214.sql');
'@
        $r = $cmd.ExecuteReader()
        $row = [ordered]@{ migrations = @{} }
        if (!$r.Read()) { throw 'No results' }
        for ($i=0; $i -lt $r.FieldCount; $i++) { $row[$r.GetName($i)] = $r.GetInt32($i) }
        if (!$r.NextResult()) { throw 'No ledger results' }
        while ($r.Read()) { $row.migrations[$r.GetString(0)] = $r.GetString(1) }
        $result[$db] = $row
        $r.Close()
    } finally { $cn.Dispose() }
}
$result | ConvertTo-Json -Depth 5 -Compress
"""


def main():
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    try:
        password = os.environ.pop("YJ_SERVER_PASS")
        sys.path.insert(0, str(SCRATCH / "mes-psrp-client"))
        from pypsrp.client import Client
        with Client("36.140.66.163", username="administrator", password=password, ssl=False,
                    port=5985, auth="negotiate", encryption="always", no_proxy=True,
                    reconnection_retries=0) as client:
            output, streams, error = client.execute_ps(CHECK)
            if error or streams.error:
                raise RuntimeError("Read-only check failed")
            result = json.loads(output)
    except Exception as exc:
        REPORT.write_text(json.dumps({"error_type": type(exc).__name__}), encoding="utf-8")
        return 1
    REPORT.write_text(json.dumps(result, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
