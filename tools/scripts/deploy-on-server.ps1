<#
  在**服务器本机**一键部署(2026-12-01) —— 给"WinRM 连不上"时的备用通道。

  背景:开发机走 WinRM 部署被服务器拒绝(401,Basic/NTLM 都拒,RDP 却能登),
  而服务器自己可以上 GitHub(`codeload.github.com`)。所以把 deploy/winrm/deploy_src.py 的
  那几步原样搬到这里,你在服务器上(RDP / 控制台,PowerShell **管理员**)跑一遍即可。

  步骤与 deploy_src.py 完全一致:
    ① 拉 GitHub 源码(zip 通道)→ ② 前端 npm build → 同步到 backend static
    → ③ Maven package → ④ 备份旧 jar / 停应用 → ⑤ 换 jar → ⑥ 起应用 → ⑦ 验收

  用法(服务器上,PowerShell 管理员):
    powershell -ExecutionPolicy Bypass -File deploy-on-server.ps1 -Ref 3d953dd44
    powershell -ExecutionPolicy Bypass -File deploy-on-server.ps1 -Ref 3d953dd44 -SkipBuild   # 复用上次构建
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Ref,
  [string]$Repo = 'MyPanda-Hash/YINJIA',
  [string]$InstallDir = 'C:\yinjia',
  [string]$WorkDir = 'C:\yj-deploy',
  [string]$TaskName = 'YINJIA-MES',
  [string]$AppPort = '8090',
  [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
function Say($m, $c = '') { if ($c) { Write-Host $m -ForegroundColor $c } else { Write-Host $m } }

$inst = $InstallDir
$src = Join-Path $WorkDir ("_src\YINJIA-" + $Ref)
$mvn = Join-Path $WorkDir 'apache-maven-3.9.9\bin\mvn.cmd'
$jar = Join-Path $inst 'app.jar'
$ts = Get-Date -Format 'yyyyMMdd-HHmmss'

Say "`n=== 部署 $Repo @ $Ref ===" Cyan

if (-not $SkipBuild) {
  # ── ① 拉源码(zip 通道,与 deploy_src.py 一致) ──
  Say "[1/7] 拉取 GitHub 源码 ..."
  $zip = Join-Path $env:TEMP ("yinjia-$Ref.zip")
  $url = "https://codeload.github.com/$Repo/zip/$Ref"
  Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing -TimeoutSec 600
  $extractRoot = Join-Path $WorkDir '_src'
  New-Item -ItemType Directory -Force -Path $extractRoot | Out-Null
  if (Test-Path $src) { Remove-Item $src -Recurse -Force }
  # zip 解出来是 YINJIA-<ref> 目录;中文文件名可能变问号,不影响构建
  Expand-Archive -Path $zip -DestinationPath $extractRoot -Force
  if (-not (Test-Path $src)) {
    $hit = Get-ChildItem $extractRoot -Directory | Where-Object { $_.Name -like 'YINJIA-*' } | Select-Object -First 1
    if (-not $hit) { throw "解压后找不到源码目录:$extractRoot" }
    $src = $hit.FullName
  }
  Say ("      SRC = " + $src)

  # ── ② 前端构建 + 同步 static ──
  Say "[2/7] 前端 npm build ..."
  Push-Location (Join-Path $src 'frontend')
  try {
    & npm.cmd ci --no-audit --no-fund 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { & npm.cmd install --no-audit --no-fund 2>&1 | Out-Null }
    & npm.cmd run build 2>&1 | Select-Object -Last 3
    if ($LASTEXITCODE -ne 0) { throw "前端构建失败(exit=$LASTEXITCODE)" }
  } finally { Pop-Location }
  $dist = Join-Path $src 'frontend\dist'
  $static = Join-Path $src 'backend\src\main\resources\static'
  robocopy $dist $static /MIR /NFL /NDL /NJH /NJS /R:1 /W:1 | Out-Null
  Say "      前端 OK"

  # ── ③ 后端打包 ──
  Say "[3/7] Maven package(3~8 分钟)..."
  if (-not (Test-Path $mvn)) { throw "找不到 mvn:$mvn(先让 deploy_src.py 装一次,或手放 Maven)" }
  Push-Location (Join-Path $src 'backend')
  try {
    & $mvn -q -DskipTests clean package 2>&1 | Select-Object -Last 5
    if ($LASTEXITCODE -ne 0) { throw "Maven 打包失败(exit=$LASTEXITCODE)" }
  } finally { Pop-Location }
  $built = Get-ChildItem (Join-Path $src 'backend\target') -Filter 'yinjia-mes-backend-*.jar' |
    Where-Object { $_.Name -notlike '*.original' } | Select-Object -First 1
  if (-not $built) { throw "找不到构建产物 yinjia-mes-backend-*.jar" }
  Say ("      构建 OK:" + $built.Name + " (" + [math]::Round($built.Length / 1MB, 1) + " MB)")
}

# ── ④ 备份 + 停应用 ──
Say "[4/7] 备份旧 jar 并停止应用 ..."
$rollback = Join-Path $inst ("backup\app-$ts.jar")
New-Item -ItemType Directory -Force -Path (Join-Path $inst 'backup') | Out-Null
Copy-Item $jar $rollback -Force
Say ("      回滚点:" + $rollback)
schtasks /end /tn $TaskName 2>$null | Out-Null
Start-Sleep -Seconds 2
Get-Process java -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$inst*" } | Stop-Process -Force
Start-Sleep -Seconds 2
Say "      已停"

# ── ⑤ 换 jar ──
Say "[5/7] 换上新 jar ..."
$newJar = $null
if (-not $SkipBuild) {
  $newJar = Get-ChildItem (Join-Path $src 'backend\target') -Filter 'yinjia-mes-backend-*.jar' |
    Where-Object { $_.Name -notlike '*.original' } | Select-Object -First 1
} else {
  $newJar = Get-ChildItem (Join-Path $src 'backend\target') -Filter 'yinjia-mes-backend-*.jar' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notlike '*.original' } | Select-Object -First 1
}
if (-not $newJar) { throw "没有可用的新 jar(-SkipBuild 时要保证上次构建产物还在)" }
Copy-Item $newJar.FullName $jar -Force
Say ("      新 jar SHA256 = " + (Get-FileHash $jar -Algorithm SHA256).Hash)

# ── ⑥ 起应用 ──
Say "[6/7] 启动应用 ..."
schtasks /run /tn $TaskName | Out-Null
$ok = $false
for ($i = 1; $i -le 40; $i++) {
  Start-Sleep -Seconds 6
  try {
    $b = @{ userName = 'admin'; password = '123456' } | ConvertTo-Json -Compress
    $r = Invoke-RestMethod -Uri "http://127.0.0.1:$AppPort/api/auth/login" -Method Post -ContentType 'application/json' -Body $b -TimeoutSec 8
    if ($r.code -eq 200) { $ok = $true; Say "      登录验证通过(第 $i 次探测)"; break }
  } catch { }
}
if (-not $ok) { throw "启动后 4 分钟内没能登录(看 C:\yinjia 下的日志)" }

# ── ⑦ 验收 ──
Say "[7/7] 验收 ..."
$tok = (Invoke-RestMethod -Uri "http://127.0.0.1:$AppPort/api/auth/login" -Method Post -ContentType 'application/json' `
        -Body (@{ userName = 'admin'; password = '123456' } | ConvertTo-Json -Compress)).data.token
$bd = (Invoke-RestMethod -Uri "http://127.0.0.1:$AppPort/api/build" -Headers @{ Authorization = "Bearer $tok" }).data
Say ("      indexChunk = " + $bd.indexChunk)
Say ("      built      = " + $bd.staticBuiltAt)
Say ("      jar        = " + (Get-FileHash $jar -Algorithm SHA256).Hash)
Say "`n=== 完成 ===" Green
Say ("  回滚点(旧 jar):" + $rollback)
Say "  回滚:停应用 → 把回滚点复制回 app.jar → 起应用"
