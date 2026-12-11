$ErrorActionPreference = 'Stop'
$script:calls = @()
function Send-MixSheetToPrinter {
    param($Sheet = $null, [array]$Rows = @(), [string]$PdfPath = '', [string]$PrinterName = '')
    $script:calls += 'MIX'
}
function Send-TableSheetToPrinter {
    param($Sheet = $null, [array]$Rows = @(), [string]$PdfPath = '', [string]$PrinterName = '')
    $script:calls += 'TABLE'
}
function Send-LabelToPrinter {
    param([string]$Title, [string]$WoNo, [int]$WoLine, [string]$ProductName, [string]$Spec,
          [string]$QrText, [string]$QrImage, [string]$PrinterName, [string]$PdfPath = '',
          [string]$QrImage2 = '', [string]$OutNo = '', [string]$Dept = '', [string]$PrintDate = '',
          [array]$Rows = @(), [string]$Paper = 'A5', [array]$Heads = @(), [string]$DeptLabel = '', [array]$Signs = @())
    $script:calls += 'LABEL'
}

function Send-JobSheet {
    <#
      一张打印任务的出纸分发器(2026-11-18):
        · 任务带 `纸面`(整张单的抬头数据)⇒ 走**专用纸表**(目前只有混料单《成型配料记录》A4 横);
        · 否则 ⇒ 还是原来的「生产领料单」版式(210×148 中一刀横,列头/部门标签/签名可覆盖)。
      三个调用点(Pdf / Printer / Auto)都从这里出去,免得再一次"改了 pdf 忘了真打印机"。
    #>
    param(
        [string]$Title, [string]$WoNo, [int]$WoLine, [string]$ProductName, [string]$Spec,
        [string]$QrText, [string]$QrImage, [string]$OutNo, [string]$Dept, [string]$PrintDate,
        [array]$Rows, [string]$Paper, [array]$Heads, [string]$DeptLabel, [array]$Signs,
        $Sheet = $null, [string]$PdfPath = '', [string]$PrinterName = ''
    )
    # 工单物料表(2026-12-11):纸面.版式 = A4_TABLE ⇒ A4 纵向「通用表格」
    # (组装物料表 / 混料物料表共用一份)。老的混料单《成型配料记录》没有 `版式` 字段,
    # 仍然走下面那条 Send-MixSheetToPrinter,一个字节不动。
    if ($null -ne $Sheet -and ([string]$Sheet.'版式') -eq 'A4_TABLE') {
        Send-TableSheetToPrinter -Sheet $Sheet -Rows $Rows -PdfPath $PdfPath -PrinterName $PrinterName
        return
    }
    if ($null -ne $Sheet) {
        Send-MixSheetToPrinter -Sheet $Sheet -Rows $Rows -PdfPath $PdfPath -PrinterName $PrinterName
        return
    }
    Send-LabelToPrinter -Title $Title -WoNo $WoNo -WoLine $WoLine -ProductName $ProductName `
                        -Spec $Spec -QrText $QrText -QrImage $QrImage -PdfPath $PdfPath -PrinterName $PrinterName `
                        -OutNo $OutNo -Dept $Dept -PrintDate $PrintDate -Rows $Rows -Paper $Paper `
                        -Heads $Heads -DeptLabel $DeptLabel -Signs $Signs
}

$base = @{
    Title = 'T'; WoNo = 'GD-1'; WoLine = 1; ProductName = 'P'; Spec = 'S'
    QrText = ''; QrImage = ''; OutNo = ''; Dept = ''; PrintDate = '2026-12-11'
    Rows = @(); Paper = 'A5'
}
# ① 新纸面:A4_TABLE
$s1 = [pscustomobject]@{ '版式' = 'A4_TABLE'; '标题' = '组装物料表' }
Send-JobSheet @base -Sheet $s1
# ② 老混料单:没有 版式 字段
$s2 = [pscustomobject]@{ '标题' = '成型配料记录'; '序号' = '1' }
Send-JobSheet @base -Sheet $s2
# ③ 无纸面:领料单老版式
Send-JobSheet @base
'dispatch=' + ($script:calls -join ',')
