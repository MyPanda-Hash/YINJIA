"""只读核对产品信息表保存冲突，结果仅留本机。"""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / "tools/archive/_sample-qc-20261214"))
from _check import server, query

(root / "_scratch").mkdir(exist_ok=True)
with (root / "_scratch/rd-compare.log").open("w", encoding="utf8") as out:
    session = server()
    print(session.ps(r"""
$ErrorActionPreference='Stop'
$doc='PI-2026-12-0444'
$form=Get-Content -LiteralPath 'C:\yinjia\backup\draft-input-174679720127046251.json' -Encoding UTF8 -Raw | ConvertFrom-Json
if($form.'编号' -ne 'PI-2026-12-0380' -or $form.'产品编号' -ne 'A-48-01'){exit 2}
$c=[Data.SqlClient.SqlConnection]::new('Server=localhost;Database=HSDZ_MES;Integrated Security=true;Application Name=RDCompare')
$c.Open()
function Read-Rows($sql) {
    $cmd=$c.CreateCommand()
    $cmd.CommandText=$sql
    $table=[Data.DataTable]::new()
    $table.Load($cmd.ExecuteReader())
    $table.Rows
}
function Compare-Value($v,$saved) {
    $v=([string]$v).Trim().Replace("\r\n","\n")
    $s=([string]$saved).Trim().Replace("\r\n","\n")
    if ($v -ceq $s) {return $true}
    if ($saved -is [datetime] -and $saved.ToString('yyyy-MM-dd') -eq $v) {return $true}
    if ($v -match '^-?\d+(\.\d+)?$' -and $s -match '^-?\d+(\.\d+)?$' -and [decimal]$v -eq [decimal]$s) {return $true}
    return $false
}
try {
    $meta=@{}
    foreach ($f in (Read-Rows "select label,col_name from yj_field where panel_code='RD_PROD_INFO'")) {$meta[$f.label]=$f.col_name}
    $h=Read-Rows "select * from rd_prod_info_head where 单据编号='PI-2026-12-0444' and 产品编号='A-48-01' and asp_user1='xieqin'"
    $d=@(Read-Rows "select * from rd_prod_info_detail where 单据编号='PI-2026-12-0444' and isnull(asp_cancel,'N')<>'Y' order by id")
    $matched=0
    foreach($f in $form.PSObject.Properties){
        if ($f.Name -in @('detail','编号','单据编号','id') -or [string]::IsNullOrWhiteSpace([string]$f.Value)){continue}
        $col=$meta[$f.Name]
        if (!$col -or !$h.Table.Columns.Contains($col)) { 'UNMAPPED '+[BitConverter]::ToString([Text.Encoding]::Unicode.GetBytes($f.Name));continue }
        if (Compare-Value $f.Value $h[$col]) {$matched++} else { 'DIFF '+[BitConverter]::ToString([Text.Encoding]::Unicode.GetBytes($f.Name))+' '+([string]$f.Value).Length+' '+([string]$h[$col]).Length }
    }
    "HEAD MATCH $matched"
    $i=0;$ok=0
    foreach($tab in $form.detail.PSObject.Properties){
        foreach($row in $tab.Value){
            foreach($key in '物料编号','物料名称','尺寸规格','数量'){
                if(Compare-Value $row.$key $d[$i][$meta[$key]]){$ok++}else{"BOM DIFF $i "+[BitConverter]::ToString([Text.Encoding]::Unicode.GetBytes($key))}
            }
            $i++
        }
    }
    "BOM ROWS $i MATCH $ok"
}finally{$c.Dispose()}
""", check=True)[1], file=out, flush=True)
    print(query(session, "HSDZ_MES", """
select h.单据编号,h.产品编号,h.asp_cancel,s.canceled,s.pending,s.shr,s.archived,s.stopped,s.saved from rd_prod_info_head h join yj_doc_status s on s.doc_no=h.单据编号 where s.panel_code='RD_PROD_INFO' and h.单据编号 in ('PI-2026-12-0380','PI-2026-12-0444');
select id,user_name,doc_no,created_at,convert(varchar(80),convert(varbinary(40),action_name),2) from yj_usage_log where user_name='xieqin' and created_at>='20261223 11:44' and panel_name=N'产品信息表' order by id;
"""), file=out, flush=True)
