# 车间前三批回归证据

[实施与验收记录](../../../docs/development/车间前三批实施与验收-20261216.md) · 2026-12-16 · 基线 `64e1c4af7`

## UI 操作

[工单汇总与来源](ego/scheduled.png) · [手机首件](ego/first-standard.png) · [手机巡线](ego/patrol-input.png)

本机 Vite 使用 5173，Spring Boot 使用 8090。登录工厂选测试库 YJ_TEST。样本编号、日期随账套内容变动。脚本使用本机测试登录指引，未内置账号密码。没有通过页面保存测试单据。

`ego/round-*.mjs` 是分轮操作记录，其中包含排查步骤。复跑时另建任务空间，使用当前仓库绝对路径，在新的临时文件夹复制需要的轮次并修改空间名、登录指引位置及测试样本。先用 `ego-browser skill` 查看当前接口。每轮用 `ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/<本次临时目录>/round-01.mjs')"` 的形式执行。根据登录状态选择相应轮次。不要把回放截图或业务明细写回仓库。

| 轮次 | 核对内容 |
|---|---|
| 01～04 | 登录测试工厂，读页面状态 |
| 05～11、29～33 | 查 A-54-08-TB，打开已有首件，刷新标准。05 和 30 在切换手机宽度时等待超时，06 和 31 重新确认页面，32～33 取值和截图 |
| 12～15、27～28 | 成型巡线切换日期，选择产品，填写实测 222.3 并读回。15 是等待侧栏收起后的截图 |
| 16～18 | 查看已完成自制料任务。16 等待超时，17～18 恢复检查。测试库历史照片缺原文件，另用独立测试文件验证上传、预览和重拍 |
| 19～20 | 打开已排产汇总、展开工单行、下载 Excel。复算时把导出另存为临时文件夹内的 bom.xlsx，用 Python 及 openpyxl 在同目录执行 `python _check_export.py` |
| 21～26 | 切换英文、日文和简体中文，恢复该地址手机模式 |
| 34～36 | 核对 8090 入口指纹，进入测试工厂的手机巡线和桌面汇总 |
| 37～41 | 读取桌面首件控件值，38 发现压降重复单位，39 复验修正，40～41 查看巡线、烧结工艺单表头 |
| 42 | 关闭本次任务空间 |

## 自动测试

在前端目录运行以下 PowerShell 命令可复跑定向集合。测试数随工作区是否包含另行开发的功能而变化。

```powershell
$cases = rg --files src | Where-Object {
  $_ -match '(mobileReportRouteOps|mobileReportNgWarn|carbonSpec|mobilePick|mobileNav|mixScan|print-formats|woBomSheet|woBoardColumns|recipeSheet|linePatrolKeys|firstInspCols|approvalDocNoRule|supplierDeliveryNotePrint|menus|dayPlan|dayPlanView|finishLabel|mobileMixScaleOnly|mixRecordRows|mixQueryDetail|selfmadeQty|selfmadeLabel|semiLabel|mixBomSinglePerProduct|mixBomOverage|scanPick|scanCode|scanOther|frameLabel|printChannel|printProfile|SelfmadeQuery\.photos|selfmadePhoto|nativeCamera|selfmade|firstInspExport|dropSpec|specCarry|moldProcSheetFixes|moldPickLabelCell|recipeCalcGuard|recipeEngine|recipeExport|sinterFlowFixes|specCarryMap|scheduledBom|selfmadePhotoSession|workReportRetry|moldStandards|QcProcInspWoPicker|asmBomSinglePerProduct)\.test\.js$'
}
node --test --test-reporter=tap $cases
```

全量回归在前端目录运行 `node --test --test-concurrency=6 --test-reporter=tap`。全量未通过项、基线对比和测试限制见实施与验收记录。

Java 使用 JDK 25，先用 Maven 编译后端。将运行时依赖置于 `backend/target/dependency`，模拟库依赖参照 [WorkshopReportRegression](../../verify/WorkshopReportRegression.java) 文件头。编译及运行以下入口，类路径使用该文件头的 `$cp`。数据库用例仅限本机测试账套，须提前执行两条迁移。

```powershell
$tests = 'WorkshopReportRegression','ScheduledBomTest','SelfmadePhotoFilesTest','SelfmadePhotoRollbackTest','FirstInspReportRollbackTest','MoldInspectionRollbackTest'
$src = $tests | ForEach-Object { "tools/verify/$_.java" }
javac -encoding UTF-8 -parameters -cp $cp -d backend/target/test-classes $src
if ($LASTEXITCODE) { throw '编译回归用例失败' }
$run = "backend/target/test-classes;$cp"
java "-javaagent:$mock" -cp $run WorkshopReportRegression
java -cp $run com.yinjia.mes.service.ScheduledBomTest
java -cp $run SelfmadePhotoFilesTest
java -cp $run SelfmadePhotoRollbackTest
java -cp $run FirstInspReportRollbackTest
java -cp $run com.yinjia.mes.service.MoldInspectionRollbackTest --rollback-test-db
```

本次独立构建以基线及 77 份本次文件生成，按 Git 换行规则逐文件核对。Vite 输出同步到后端资源目录，再用 Maven 打包。包内前端入口为 `index-DgMupKpc.js`，本地构建的 jar SHA256 为 `3BF2AE5358FD857EA5A1C4791386FC5B054D3588562CC09798DA11A3E0711872`。此记录只对应本机独立包。
