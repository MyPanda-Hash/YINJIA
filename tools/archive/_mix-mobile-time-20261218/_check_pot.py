"""上线后只读检查用户提供的工单，核对原计量单位和 kg 汇总。"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / '_release-169-20261218'))
from _units import server, root


def main():
    s = server()
    user, pw = (s.cfg["server"][k].replace("'", "''") for k in ("app_user", "app_pass"))
    rc, data, _ = s.ps(rf"""$ErrorActionPreference='Stop'
    $api='http://127.0.0.1:8090/api'
    $b=@{{userName='{user}';password='{pw}';factory='YJ'}} | ConvertTo-Json -Compress
    $l=Invoke-RestMethod "$api/auth/login" -Method Post -ContentType 'application/json' -Body $b -TimeoutSec 15
    if (!$l.data.token -or $l.data.user.factory -ne 'YJ') {{exit 2}}
    $h=@{{Authorization=('Bearer '+$l.data.token)}}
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
