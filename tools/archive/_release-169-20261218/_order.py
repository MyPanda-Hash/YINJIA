"""上线后只读检查用户提供的工单，核对原计量单位和 kg 汇总。"""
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
    $r=Invoke-WebRequest -UseBasicParsing "$api/px/mix/task?orderNo=GD-2026-12-0007&lineNo=1&maxWeight=100" -Headers $h -TimeoutSec 30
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
    Write-Output "ROWS=$($rows.Count) HP_G=$($hp[0].'整单应投') HP_KG=$([decimal]$hp[0].'整单应投'/1000) SUM_KG=$kg API_KG=$($v.data.'整单应投合计')" """)
    if rc != 0 or not data.startswith("ROWS="):
        raise SystemExit(1)
    with (root / '_scratch/release-1218/order.log').open('x', encoding='utf8') as log:
        print(data, file=log)


if __name__ == '__main__':
    main()
