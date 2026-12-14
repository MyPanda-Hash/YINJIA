# 工单排产单线验收（2026-12-14）

## 本地开发账套

| 账套 | 检查产线数 | 在排明细 | 不同工单号和行号组合 | 重复 | 完工行追溯 id |
| --- | ---: | ---: | ---: | ---: | ---: |
| HSDZ_MES | 30 | 19 | 19 | 0 | 3218 |
| HSDZ_MES_TEST | 32 | 19 | 19 | 0 | 2207 |

`_ActiveScheduleCheck.java` 直接调用服务读取数据。逐线核对工单归属、排产数量、已报量、未完成量、日计划和排单计划的工序，并比对全部产线的行集和车间权限。没有生成工单或实际打印。

- [2 号车间](final-mold.png) 仅保留 3 行，合计计划 11000，已报 300，剩余 10700。部分报工的 GD-2026-10-0228 第 3 行仍在此处。
- [切炭2(自动)](final-cut.png) 仅有 GD-2026-11-0008 第 1 行，计划 5000，已报 0。原成型工序的欠产没有带入。
- [进度看板点成型](final-focus.png) 后，定位到当前工序切炭。点击已完工的 GD-2026-11-0030 进入[生产工单按行追溯](final-history.png)，产线为 6 号机，排产数量 976。
- [英语](final-en.png)及[日语](final-ja.png)检查工具栏和合计，验证后恢复简体中文。

## 复跑

使用 JDK 25，在项目根目录执行。下面假定已在 `backend` 完成 Maven 打包。验收目录在 `_scratch` 下新建，避免覆盖归档的截图。

```powershell
$dir = New-Item -ItemType Directory -Path ("_scratch/ego-wo-current-" + (Get-Date -Format yyyyMMdd-HHmmss))
Copy-Item -Path tools/archive/_wo-current-line-20261214/* -Include *.java,*.mjs -Destination $dir
$jarPath = (Resolve-Path backend/target/yinjia-mes-backend-0.1.0.jar).Path
Push-Location $dir
& "$env:JAVA_HOME/bin/jar.exe" xf $jarPath BOOT-INF/lib BOOT-INF/classes
$cp = "$($dir.FullName)/BOOT-INF/classes;$($dir.FullName)/BOOT-INF/lib/*"
& "$env:JAVA_HOME/bin/java.exe" -cp $cp _ActiveScheduleCheck.java
Start-Process -FilePath "$env:JAVA_HOME/bin/java.exe" -WindowStyle Hidden -ArgumentList @('-cp', $cp, '_Preview.java') -WorkingDirectory $dir.FullName
Pop-Location
```

`_Preview.java` 使用本机 8092 端口，关闭重复的启动初始化、定时任务和金蝶预热。已运行时直接复用。开发用 5173 只看工具栏，新版前后端联调在 8092。界面沿用项目开发账号登录，数据变化后按实际工单调整样例断言。

在仓库根目录执行 `ego-browser skill`，再按 01、02、03、19、20、21、22 的顺序运行。04 至 18 为定位过程，最终验证不依赖这些轮次。

```powershell
foreach ($n in '01','02','03','19','20','21','22') {
    $url = ([uri](Join-Path $dir.FullName "round-$n.mjs")).AbsoluteUri
    ego-browser nodejs -e "await import('$url')"
    if ($LASTEXITCODE -ne 0) { break }
}
```
