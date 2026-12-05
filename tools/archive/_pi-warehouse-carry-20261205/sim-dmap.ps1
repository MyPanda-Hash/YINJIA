<#
  复现 / 回归脚本:模拟 PanelConfigService.buildSelectConfig() 的**明细行映射**,
  对比「补 {仓库→仓库} 同义词之前 / 之后」各条链路 detailMap 里有没有「仓库」。

  判据与源码逐字对齐(PanelConfigService.java):
    ① 同名循环:按来源明细 seq 升序(同 seq 按 id),目标明细有同名 label 才收,**上限 14 条**;
    ② 同义词循环:命中即补(不占 14 条名额),按**目标字段**去重(mapped)。

  用法(工作目录 = 仓库根):
    powershell -ExecutionPolicy Bypass -File tools\archive\_pi-warehouse-carry-20261208\sim-dmap.ps1

  输入 = 同目录 _q-flowfields.out(由 _q-flowfields.sql 打正式库导出:
    SELECT panel_code, label, place, seq, id FROM yj_field WHERE panel_code IN (…) ORDER BY panel_code, seq, id)
#>
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$data = Import-Csv (Join-Path $here '_q-flowfields.out') -Delimiter '|' -Encoding UTF8

$byPanel = @{}
foreach ($r in $data) {
    if ($r.panel_code -eq 't') { continue }          # 表头行
    if (-not $byPanel.ContainsKey($r.panel_code)) { $byPanel[$r.panel_code] = @() }
    $byPanel[$r.panel_code] += $r
}

function Sim-DetailMap($src, $tgt, [bool]$withNewSynonym) {
    $s = $byPanel[$src]; $t = $byPanel[$tgt]
    if (-not $s -or -not $t) { return $null }
    $tgtDets = @{}
    foreach ($f in $t) { if ($f.place -like '*detail*') { $tgtDets[$f.label] = 1 } }

    $dmap = @(); $mapped = @{}
    foreach ($f in $s) {                                   # ① 同名(上限 14)
        if ($dmap.Count -ge 14) { break }
        if ($f.place -notlike '*detail*') { continue }
        if ($tgtDets.ContainsKey($f.label) -and -not $mapped.ContainsKey($f.label)) {
            $mapped[$f.label] = 1; $dmap += , @($f.label, $f.label)
        }
    }
    $srcLabels = @{}
    foreach ($f in $s) { if ($f.place -like '*detail*') { $srcLabels[$f.label] = 1 } }

    $syns = @(@('仓库', '仓库代码'), @('仓库代码', '仓库'))   # ② 同义词(改前)
    if ($withNewSynonym) { $syns += , @('仓库', '仓库') }   # 本次新增
    foreach ($syn in $syns) {
        if ($srcLabels.ContainsKey($syn[0]) -and $tgtDets.ContainsKey($syn[1]) -and -not $mapped.ContainsKey($syn[1])) {
            $mapped[$syn[1]] = 1; $dmap += , @($syn[0], $syn[1])
        }
    }
    return , $dmap
}

$pairs = @(
    @('QC_RECV', 'PURCHASE_IN'),   # ← 本次修的那条(免检直达)
    @('QC_INSP', 'PURCHASE_IN'),
    @('QC_RECV', 'QC_INSP'),
    @('QC_INSP', 'QC_RETURN'),
    @('PU_ORDER', 'QC_RECV'),
    @('SO_ORDER', 'SALE_OUT'),
    @('SO_ORDER', 'SALE_IN'),
    @('SO_ORDER', 'WO_ORDER'),
    @('SO_ORDER', 'OUTSOURCE_ORDER'),
    @('PU_ORDER', 'OTHER_IN')
)

'{0,-24} {1,-8} {2,-9} {3,-11} {4}' -f '链路', 'dmap条数', '改前有仓库', '改后有仓库', '结论'
'-' * 78
foreach ($p in $pairs) {
    $src = $p[0]; $tgt = $p[1]
    if (-not $byPanel[$src] -or -not $byPanel[$tgt]) { '{0,-24} (面板未登记,跳过)' -f "$src->$tgt"; continue }
    $old = Sim-DetailMap $src $tgt $false
    $new = Sim-DetailMap $src $tgt $true
    $oldHas = (@($old | Where-Object { $_[1] -eq '仓库' }).Count -gt 0)
    $newHas = (@($new | Where-Object { $_[1] -eq '仓库' }).Count -gt 0)
    $verdict = if ($oldHas -eq $newHas) { '不变' } else { '★ 本次变化' }
    '{0,-24} {1,-8} {2,-9} {3,-11} {4}' -f "$src->$tgt", "$($old.Count)", $oldHas, $newHas, $verdict
}
