param([switch]$Prepare)
$ErrorActionPreference='Stop'
$base='http://127.0.0.1:8096/api'
$pw=$env:YINJIA_TEST_PASSWORD
if(!$pw){ throw 'Set YINJIA_TEST_PASSWORD' }
$login=(Invoke-RestMethod -Uri "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{userName='admin';password=$pw;factory='YJ_TEST'}|ConvertTo-Json)).data
if($login.user.factory -ne 'YJ_TEST'){throw "wrong factory"}
$headers=@{Authorization="Bearer $($login.token)"}
function Invoke-FrameTest($endpoint,$body){
    $resp=Invoke-RestMethod -Method Post -Uri "$base/px/semi/$endpoint" -Headers $headers -ContentType 'application/json;charset=UTF-8' -Body ($body|ConvertTo-Json)
    if($resp.code -ne 200){throw $resp.message}
    $resp.data
}
function Assert-Refusal($path,$obj,$pattern){
    try { Invoke-FrameTest $path $obj | Out-Null }
    catch {
        $reason=$_.Exception.Message
        if ($_.ErrorDetails.Message) { $reason=($_.ErrorDetails.Message|ConvertFrom-Json).message }
        if($reason -match $pattern) { Write-Host "PASS $pattern";return }
        throw
    }
    throw "should have been rejected $pattern"
}
function Get-FrameInput($n) {
    $no="PL-FRAME-1214-$n"
    $doc=(Invoke-RestMethod -Headers $headers -Uri "$base/px/semi/print/doc?docNo=$no").data
    if (!$doc.件数){$w=Invoke-FrameTest 'print/weigh' @{混料单号=$no;重量=12.5;物料水分='2'}}else{$w=$doc.明细[0]}
    if(!$w.二维码内容){throw 'no QR'}
    @{工单号=$doc.工单号;工单行号=$doc.工单行号;二维码内容=$w.二维码内容;半成品件id=$w.行id;张数=2;请求号=[guid]::NewGuid().ToString()}
}
$a=Get-FrameInput A
$b=Get-FrameInput B
if($Prepare){$a.二维码内容;$b.二维码内容;return}
$bad=$a.Clone()
$bad.工单行号=2
Assert-Refusal 'frame/scan' $bad '标识卡与工单行不符'
$bad=$a.Clone()
$bad.二维码内容=$b.二维码内容
Assert-Refusal 'frame/print' $bad '标识卡与工单行不符'
foreach($q in 0,101,1.5){$bad.张数=$q;Assert-Refusal 'frame/print' $bad '打印张数'}
$r=Invoke-FrameTest 'frame/print' $a
Assert-Refusal 'frame/print' $a '已登记'
Assert-Refusal 'print/undo' @{行id=$a.半成品件id} '已灌料'
$jobs=1..3|ForEach-Object -Parallel {
    $item=$using:b
    $body=$item.Clone()
    $body.请求号=[guid]::NewGuid().ToString()
    (Invoke-RestMethod -Method Post -Uri "$using:base/px/semi/frame/print" -Headers $using:headers -ContentType 'application/json;charset=UTF-8' -Body ($body|ConvertTo-Json)).data
}
if($jobs.Count -ne 3 -or ($jobs.单据编号 | Sort-Object -Unique).Count -ne 3 -or @($jobs.批次号|Sort-Object -Unique).Count -ne 1 -or $r.批次号 -eq $jobs[0].批次号){throw 'concurrent allocation'}
$c=Get-FrameInput C
$a.请求号=[guid]::NewGuid().ToString()
$again=Invoke-FrameTest 'frame/print' $a
if($again.批次号 -in @($r.批次号,$jobs[0].批次号)){throw 'A B A'}
$a.半成品件id=0
if((Invoke-FrameTest 'frame/scan' $a).候选.Count -ne 2){throw 'ambiguous'}
@($r)+$jobs+@($again) | Select-Object 单据编号,批次号,张数,二维码内容,生产日期 | Format-Table
Write-Host 'PASS'
