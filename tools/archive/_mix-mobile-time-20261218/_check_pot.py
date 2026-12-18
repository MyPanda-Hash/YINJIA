"""上线后只读检查用户提供的工单，核对原计量单位和 kg 汇总。"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / '_release-169-20261218'))
from _units import server, root, query
import re


def forming_sample(s, login, phase):
    """按相同的正式工单行对比发布前后，只读查询，不提交单据。"""
    folder = root / '_scratch/mix-forming-release-1218'
    if phase == 'sample':
        extra = query(s, 'HSDZ_MES', """SELECT TOP(4) RTRIM(p.pl_no), p.pl_xc
          FROM dbo.plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND p.pl_sl>0
          AND EXISTS (SELECT 1 FROM dbo.bs_route r WHERE r.工艺路线编码=p.工艺路线
            AND r.工序名称=N'成型' AND r.换算率=0.5 AND ISNULL(r.asp_cancel,'N')<>'Y')
          AND EXISTS (SELECT 1 FROM dbo.bs_mix_bom b WHERE b.产品编号 IN (p.dm,RTRIM(p.dm)+'-tb')
            AND b.烧结类型=N'烧结工艺清单' AND ISNULL(b.asp_cancel,'N')<>'Y'
            AND ISNULL(b.状态,N'启用')<>N'停用')
          ORDER BY CAST(p.pl_sl AS bigint)%2 DESC,p.id DESC""")
        rows = list(dict.fromkeys(['GD-2026-12-0005|1','GD-2026-12-0007|1',
                                   'GD-2026-11-0037|1','GD-2026-11-0025|1']+extra.splitlines()))
        (folder/'orders.txt').write_text('\n'.join(rows), encoding='utf8')
    rows = (folder/'orders.txt').read_text('utf8').splitlines()
    if not 0 < len(rows) <= 8 or not all(re.fullmatch(r'[A-Za-z0-9-]+\|\d+', x) for x in rows):
        raise ValueError('sample')
    orders = ','.join("'"+row+"'" for row in rows)
    rc, data, _ = s.ps(login + f"\n$orders=@({orders})\n" + r"""
function Read-Panel($path,$payload){
 $params=@{Headers=$h;UseBasicParsing=$true;TimeoutSec=25}
 if($payload){$params.Method='Post';$params.Body=[Text.Encoding]::UTF8.GetBytes(($payload|ConvertTo-Json -Compress));$params.ContentType='application/json'}
 $resp=Invoke-WebRequest "$api/px/$path" @params
 $v=[Text.Encoding]::UTF8.GetString($resp.RawContentStream.ToArray())|ConvertFrom-Json
 if($null -ne $v.code -and $v.code -ne 200){throw 'api'}
 if($v.data){return $v.data}
 return $v
}
foreach($x in $orders){
 $n,$i=$x.Split('|');$q="orderNo=$n&lineNo=$i"
 $line=(Read-Panel "woBomSheet/lines?$q").list|Select-Object -First 1
 if(!$line){Write-Output "$x MISSING";continue}
 $id=$line.'行id'
 $t=Read-Panel 'processTask/detail' @{'工单号'=$n;'工单行id'=$id}
 $op=$t.'工序步骤'|Where-Object {$_.工序 -eq '成型'}|Select-Object -First 1
 $w=Read-Panel "woBomSheet/preview?$q&rowId=$id&kind=%E6%B7%B7%E6%96%99"
 Write-Output "$x QTY=$($line.排产数量) RATE=$($op.换算率) FORM=$($op.计划量) BASE=$($w.需求基数) ITEMS=$(@($w.明细).Count)"
 try {
  $m=Read-Panel "mix/task?$q&maxWeight=0"
  $bom=(Read-Panel ('mix/bom?productCode='+[Uri]::EscapeDataString($m.产品编码))).list
  $ok=0
  foreach($r in $m.明细){
   $u=$bom|Where-Object {$_.子件代码 -eq $r.物料编号}|Select-Object -First 1
   if($u -and $u.子件单位 -eq $r.单位 -and [Math]::Abs([decimal]$u.标准用量*[decimal]$op.计划量-[decimal]$r.整单应投) -le 0.000051){$ok++}
  }
  Write-Output "$x SCAN_KG=$($m.整单应投合计) USED_KG=$($m.已投合计) MATCH=$ok/$(@($m.明细).Count)"
 }catch{Write-Output "$x SCAN-UNAVAILABLE"}
}""")
    with (folder/(phase+'.log')).open('x',encoding='utf8') as fp:
        print(data, file=fp)
        print('RESULT: READ-OK' if not rc and data else 'RESULT: FAIL-READ-'+str(rc), file=fp)
    if rc or not data:
        raise SystemExit(1)


def main():
    s = server()
    user, pw = (s.cfg["server"][k].replace("'", "''") for k in ("app_user", "app_pass"))
    login = rf"""$ErrorActionPreference='Stop'
    $api='http://127.0.0.1:8090/api'
    $b=@{{userName='{user}';password='{pw}';factory='YJ'}} | ConvertTo-Json -Compress
    $l=Invoke-RestMethod "$api/auth/login" -Method Post -ContentType 'application/json' -Body $b -TimeoutSec 15
    if (!$l.data.token -or $l.data.user.factory -ne 'YJ') {{exit 2}}
    $h=@{{Authorization=('Bearer '+$l.data.token)}}
    """
    if sys.argv[1:] in (['sample'], ['recheck']):
        return forming_sample(s, login, sys.argv[1])
    rc, data, _ = s.ps(login + rf"""
    foreach ($limit in 0,100) {{
    $r=Invoke-WebRequest -UseBasicParsing "$api/px/mix/task?orderNo=GD-2026-12-0007&lineNo=1&maxWeight=$limit" -Headers $h -TimeoutSec 30
    $v=[Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray()) | ConvertFrom-Json
    if ($v.code -ne 200 -or $v.data.'工单行号' -ne 1) {{exit 3}}
    $rows=$v.data.'明细'
    $hp=@($rows | Where-Object {{$_.'物料编号' -eq 'HP-08'}})
    if ($hp.Count -ne 1 -or $hp[0].'单位' -ne 'g') {{exit 4}}
    $kg=[decimal]0
    foreach ($row in $rows) {{
        if ($row.'单位' -eq 'g') {{$kg+=[decimal]$row.'整单应投'/1000}}
        elseif ($row.'单位' -eq 'kg') {{$kg+=[decimal]$row.'整单应投'}}
        else {{exit 5}}
    }}
    if ([math]::Abs($kg-[decimal]$v.data.'整单应投合计') -gt 0.000051) {{exit 6}}
    Write-Output "ROWS=$($rows.Count) LIMIT=$limit SUM_KG=$($v.data.'整单应投合计') USED_KG=$($v.data.'已投合计') LEFT_KG=$($v.data.'剩余应投合计') POT_KG=$($v.data.'本批混料重量') HP_G=$($hp[0].'整单应投') USED_G=$($hp[0].'已投') LEFT_G=$($hp[0].'剩余应投') NEED_G=$($hp[0].'本批应投') NEED_KG=$([decimal]$hp[0].'本批应投'/1000) RATIO=$($hp[0].'配方比例') PCT=$($hp[0].'允许误差百分比') TARGET=$($hp[0].'称量目标') LOW=$($hp[0].'允许下限') HIGH=$($hp[0].'允许上限')"
    }} """)
    if rc != 0 or not data.startswith("ROWS="):
        raise SystemExit(1)
    with (root / '_scratch/net-hidden-1218/after.log').open('x', encoding='utf8') as log:
        print(data, file=log)


if __name__ == '__main__':
    main()
