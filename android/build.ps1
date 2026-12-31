# build.ps1 — 不用 Gradle,直接用 Android SDK 的 build-tools 打出 APK(2026-10-20)
#
# 为什么手搓而不上 Gradle:本机没有 Gradle、也没有 Android Studio(Gradle 首次运行还要联网拉
#   插件与依赖)。这个壳只有 2 个 Activity + 1 个 ZXing jar,用 aapt2 / javac / d8 / apksigner
#   四步就够,几十秒出包,离线也能重复构建。
#
# 用法(仓库根):
#   powershell -ExecutionPolicy Bypass -File android\build.ps1            # 出包
#   powershell -ExecutionPolicy Bypass -File android\build.ps1 -Install   # 出包并 adb 安装到已连的手机
#
# 不传 -WebDist 时先重建 Android 专用前端。指定目录也必须使用 android 模式。
#   本仓库常有**别的任务没提交的前端改动**(多会话并行),直接打 frontend\dist 会把别人的
#   半成品烘进工人手机的 APK。要出「只含已提交状态」的包时,先建一个指向 HEAD 的临时工作树:
#     git worktree add --detach .tmp/apk-head HEAD
#     New-Item -ItemType Junction .tmp/apk-head\frontend\node_modules  frontend\node_modules
#     cd .tmp\apk-head\frontend; npm run build -- --mode android --outDir ../android/dist/web --emptyOutDir
#   再 `build.ps1 -WebDist .tmp\apk-head\android\dist\web`。
#
# 产物:android\dist\yinjia-mes-<version>.apk(debug 签名,可直接侧载)
param(
  [switch]$Install,
  [string]$WebDist = ''
)

$ErrorActionPreference = 'Stop'
# $PSScriptRoot 在个别调用方式(如 `powershell -File` + 老版本宿主)下会是空 ⇒ 回退到 MyCommand
$here = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Definition }
$root = Split-Path -Parent $here               # 仓库根
$proj = $here                                   # android/
$app  = Join-Path $proj 'app'
$build = Join-Path $proj 'build'
$dist  = Join-Path $proj 'dist'

# SDK:探测顺序见 sdk.ps1(环境变量 → %LOCALAPPDATA%\Android\Sdk → 各盘根常见安装名,
# 如本机的 E:\SDK),不再要求手工设 ANDROID_HOME。
. (Join-Path $here 'sdk.ps1')
$sdk = Get-AndroidSdk
if (-not $sdk) { throw '找不到 Android SDK(设 ANDROID_HOME,或把 SDK 放在 <盘>:\SDK / <盘>:\Android\Sdk)' }

# 版本目录一律"优先已验版本,找不到就取现有最新",不再写死单一版本
$btList = @(Get-ChildItem (Join-Path $sdk 'build-tools') -Directory -ErrorAction SilentlyContinue |
  Sort-Object { try { [version]$_.Name } catch { [version]'0.0.0' } } -Descending)
if ($btList.Count -eq 0) { throw "找不到 build-tools:$sdk\build-tools" }
$btDir = $btList | Where-Object { $_.Name -eq '34.0.0' } | Select-Object -First 1
if (-not $btDir) { $btDir = $btList | Where-Object { Test-Path (Join-Path $_.FullName 'aapt2.exe') } | Select-Object -First 1 }
if (-not $btDir) { throw "找不到带 aapt2 的 build-tools:$sdk\build-tools" }
$bt = $btDir.FullName
# d8 必须取**新版**:34.0.0 自带的 d8(8.2.2)在 JDK 23/25 上会 NPE 崩溃(实测
# "Compilation failed with an internal error"),35.0.1 的 8.6.2 正常。
# ⇒ 按版本号倒序挑第一个带 d8.bat 的(36/37 等更高版本将来也自动可用)。
$btD8 = @($btList | Where-Object { Test-Path (Join-Path $_.FullName 'd8.bat') } |
  Sort-Object { try { [version]$_.Name } catch { [version]'0.0.0' } } -Descending) | Select-Object -First 1 -ExpandProperty FullName
if (-not $btD8) { throw '找不到可用的 d8(build-tools)' }

# 平台:优先 android-34(aapt2 link 的 targetSdk 就写 34),没有就取现有最高
$plat = Join-Path $sdk 'platforms\android-34\android.jar'
if (-not (Test-Path $plat)) {
  $plat = Get-ChildItem (Join-Path $sdk 'platforms') -Directory | Sort-Object { try { [int]($_.Name -replace '\D', '') } catch { 0 } } -Descending |
    ForEach-Object { Join-Path $_.FullName 'android.jar' } | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $plat) { throw "找不到 android.jar:$sdk\platforms" }
$androidJar = $plat

# JDK:优先 JAVA_HOME,其次 JDK 25 常见路径(与仓库其它脚本同一套探测)
$javaHome = $env:JAVA_HOME
if (-not $javaHome -or -not (Test-Path (Join-Path $javaHome 'bin\javac.exe'))) {
  foreach ($c in @("$env:USERPROFILE\.jdks\temurin-25.0.4.1", "$env:USERPROFILE\.jdks\ms-25.0.4", 'C:\Program Files\Java\jdk-25', 'D:\Program Files\Java\jdk-25')) {
    if (Test-Path (Join-Path $c 'bin\javac.exe')) { $javaHome = $c; break }
  }
}
if (-not $javaHome) { throw '找不到 JDK 25(设 JAVA_HOME)' }

$version = '1.0.68'
# ── 版本 —— versionName / versionCode 的**唯一真源**(Manifest 里不写,见 README §0)──
# 1.0.51 = 52 成型配方替代料扫码、生产领退料追溯、品质汇总权限修复及样品明细换行
# 1.0.50 = 51 研发测试表、品质签字、采购送货单和登录修复
# 1.0.49 = 50 工单物料表显示全仓现存量，更新自制料录入卡片及标签选纸
# 1.0.48 = 49 外部样品草稿改号后保留明细、按新编号回显，保留成品仓位与标签功能
# 1.0.47 = 48 成品仓位分单、扫码拣货与调拨、超量确认、撤销权限和历史标签预览
# 1.0.46 = 47(2026-12-14，本地源码 1a96dbb98，领料分岗、工单物料表、分锅称量、灌料框标及成品打码)
# 1.0.45 = 46(2026-12-11 第二次出包:整站前端重打,原生壳未改 —— 1.0.44 之后只有 1 个前端修复):
#           ① **手机端「生产领料」列表混料卡片白屏**修复(847928707):MobilePickList.progText() 调 fmtQty
#              却没 import ⇒ 渲染到混料卡片 ReferenceError、整片白;补 import + 新增护栏
#              `business/mobileViewImports.test.js`(手机 5 页静态扫描:调用的纯函数必须 import 或本地定义);
#           ② 847928707 的手机包入口为 index-Bi6hUtdc.js。部署台账 #146 已记录网页端修复及验收。
# 1.0.44 = 45(2026-12-11:整站前端重打,原生壳未改 —— 1.0.43 之后 23 个前端提交):
#           ① **扫码领料「用料表」可编辑 + 分批生单**(提交本批 / 结单,一工单多轮领料)+ **混料多轮领料**;
#           ② **送货单打印**:窄纸(<=700px)右边不再整块裁掉、新增 241×140 联单版式、联单行表按内容列宽;
#           ③ 扫码混料「物料水分」改到**半成品称重提交**且必填;「已投 / 剩余应投」按前面各锅实投计算;
#           ④ **合单生单加「选择送货单」**(按送货单带入批次号/本次送货/赠品数量)、送货单(无金额)去交期列、
#              打材料码弹窗批次号/生产日期改整单统一填、生单页「领料单」打印默认不勾选;
#           ⑤ **标识卡**:商品标识卡改竖排、二维码内缩、内容整体下移 27mm(横版一次打全);新增自制料标识卡(75×100);
#           ⑥ **菜单**:「试验记录汇总表」改名「使用记录汇总表」+ 新增「设备使用汇总表」独立页(导出/权限);
#           ⑦ 产品信息表双列版式 + 产品名称输入带入规格书;标准库维护改完只刷配置、不再冲掉填写;
#           ⑧ 待检验目录「挂靠单据已作废」给原因并可关掉死行;规格书标准库勾选落点修复、修订记录只读补 18 行;
#           ⑨ 扫码混料「已投/剩余应投」按前几锅实投重算。
#           ✅ 服务器 jar 已到 bc0cbb742(部署台账 #145),本包接口全在 —— 只装 APK 即与线上口径一致。
# 1.0.43 = 44(2026-12-09:整站前端重打,原生壳未改 —— 1.0.42 之后对齐 origin/main 的 47 个提交):
#           ① **批次号改「日期-序号」**(yyyyMMdd-NN),按**不同物料编码**取号(不同物料可同号),
#              生单/打印逐行带、号落明细行(单头只在整单一个物料时带);作废号回收只数存活行;
#           ② **来料检验单「跳检审核」**:不填合格数量直接审核、整单全数进采购入库;
#              明细加「不合格率 / 是否全部入库」并随链带入采购入库行;
#           ③ **历史送货单打印**重做:选单 → 弹窗填「每箱数量 / 批次号」→ 打印,下面打印记录可补打;
#              双击行进入打材料码;合单的一批单一起打;
#           ④ **打印纸型可调**(自动/纵向/横向/联单)+ 全版式打印基线(@page 钉纸型、线宽/字号/纯黑);
#              打印订单无金额弹窗补备注列;
#           ⑤ **混料**:同一物料一锅只能一个批次(不同批次拆锅编号)、分锅提示与后端拦截对齐;
#              配料批次号只在同一天内复用(跨天取新号,流水超 99 加位);
#           ⑥ en 词条并集(补 51 条)。
#           ⚠ 服务器 jar 是 e13a9b24b(台账 #130),本包前端到 HEAD d8f2c7c9d ⇒ 要再换 jar 并按迁移链补齐
#           (批次号号池 yj_batch_no_seq 等),否则送货单弹窗填数量/双击行、打印纸型、跳检审核都会缺接口。
# 1.0.42 = 43(2026-12-09:整站前端重打,原生壳未改 —— 1.0.41 之后的前端改动):
#           ① 生产工单**补工单**:欠产按缺口(需求数量 − 已审核入库数量)另建独立工单(新 GD 号 + 是否补工单/
#              来源工单号/来源行 id,原单数量与销售订单占用都不动);原单结案判据改「入库 + 补产计划量 ≥ 排产」;
#              删补工单时原单结案退回;列表两列 + 权限词 replenish;
#           ② 扫码混料:配料批次号按**物料批次组合复用**(同批次沿用同一个号、只加第 N 锅)、
#              「最大混料重量」改**只在页面内缓存不写库**(输入防抖只重拉明细),转速/物料水分提交后沿用;
#           ③ 自制料子批次加「数量」列,二维码改 材料名#主批次#总数量(录入/查询/导出/打印同格式)。
#           ⚠ 依赖服务器新版 jar + 3 条迁移(补工单 plang 三列+触发器+replenish 授权 / 自制料数量列与字段 /
#           混料新接口口径);服务器仍是 c079911d2 ⇒ 要连同 jar 与迁移一起部署。
# 1.0.41 = 42(2026-12-09:整站前端重打,原生壳未改 —— 分出 1.0.40 之后的前端改动):
#           ① 扫码混料**分锅混料 + 配料批次号**(填最大混料重量并落库、按剩余量算本锅应投、
#              一批=一张混料单=一条记录=一件半成品、提交本锅后可继续下一锅;电脑端混料记录印配料批次号/第N锅);
#           ② 工序「参与排产」标识 + 工序「默认车间」改真实车间并接入排产判据(投料不排产);
#           ③ 手机工序报工:有「本人自审」的账号提交即直审;④ 产成品入库不再覆盖手填仓库;
#           ⑤ 产品文件列表点状态改 ?docNo= 深链;⑥ 混料物料清单加「超额数量%」(默认 3)。
#           ⚠ 分锅混料依赖服务器 2947c7239 那版 jar(/px/mix/weight、按锅计划与提交);
#           服务器仍是 c079911d2 ⇒ 要一并部署 jar,否则手机上分锅那张卡会报错。
# 1.0.40 = 41(2026-12-08:整站前端重打,原生壳未改 —— 合并 origin/main 后重打,与服务器同源):
#           ① 出货检验(功能/表观)纸面「红框四项必填」;② 不合格品处理单(来料)从 来料品质 搬进 质量单据;
#           ③ 生产看板「待品质检验」改成逐单明细(首件/出货检验功能分开、点行开单)+ 环下徽标;
#           ④ 待检验目录:作废单据行删不掉 修复;⑤ 出货检验「检验项目」行高守卫 12 → 20(长文本);
#           ⑥ 打印审计:首件/质量单据单页化;⑦ 检验报告检测结果换行。
#           本版**无新增后端接口**,服务器早一版 jar 也能开界面;手机上要看到这批改动必须换包。
# 1.0.39 = 40(2026-12-07:整站前端重打,原生壳未改 —— 半成品称重改单件 + 混料记录扫码明细补全):
#           ① 「半成品称重 · 打标」改成**一件成品**:删掉重量输入框 /「取秤值」中转 /「称重加一件」,
#              改成「成品称重 0/1」+ 整宽「称重提交」(点一下直接拿秤上实时读数落库并打标识卡),
#              已称过后只给「重新过秤」;② 「混料记录扫码」的投料明细补齐 **添加比例 / 规格型号 /
#              单位 / 应投合计·实投合计**(之前只印 5 项,用户报「没有把明细数据全部显示出来(如比例那些)」)。
#           依赖服务器新版 jar(weigh 单件闸门 + bySemi 带两个合计字段),老 jar 会缺合计。
# 1.0.38 = 39(2026-12-08:整站前端重打,原生壳未改 —— 自制料拍照三段各自一张卡):
#           用户口径「每个展开应该是自己对应的,而不是合在一个大块里面」⇒ 没录子批次 / 待拍照 /
#           已拍照完成 三段各占一张卡(标题条 + 自己那几张单),收起只影响自己那一张卡。
#           同时带上云端 178c2e4b5 之前那批前端(合单送货单/采购订单打印额度)。
# 1.0.37 = 38(2026-12-08:整站前端重打,原生壳未改 —— 自制料制程拍照):
#           ① 两面改称「流程卡 / 配料表」(只改显示,附件锚点仍是 正面照片-/反面照片-);
#           ② 列表只显示已保存的单据(点过保存 / 录过子批次 / 已拍过照片);
#           ③ 列表分三段且每段可收缩,「已拍照完成(照片数量完整)」单独一段排最下方。
#           依赖服务器 928f30e46 那版 jar(SelfmadePhotoService.docs 收紧了过滤口径)。
# 1.0.36 = 本版(2026-12-04:整站前端重打,原生壳未改 —— 入口 assets/index-BCTjmE9I.js,与服务器同一份构建):
#           ① 制程记录查询:手机拍的**正面照并进「流程卡」、反面照并进「配料表」**(按用户口径不额外加列);
#           ② 混料记录只收**已提交**的单(草稿不进记录)、配料人/确认人/操作人一律印**姓名**;
#           ③ 扫码混料「已完成」单据行内的「去称重 / 打半成品标」+「补打标识卡」(称重入口不再单独一张卡);
#           ④ 自制料制程拍照列表挡掉空壳单 + 点图看大图 + 重拍按钮放大。
#           依赖服务器 4b77ee56d 那版 jar。
# 1.0.35 = (2026-12-08:整站前端重打,原生壳未改 —— 合并云端 origin/main 后的新版前端):
#           ① 扫码混料**去掉顶部「半成品称重 · 打标」独立入口卡**:称重包在流程里(提交即跳这一单的
#              称重页),事后接着称件/补打在「已完成」每一单行内(「去称重 / 打半成品标」+「补打标识卡」,
#              没称过件的单点补打直接进称重页);② 来料品质流程看板:暂收退回格与不合格行带「退货数量」;
#           ③ 自制料制程拍照列表挡掉空壳单、点照片看大图、重拍按钮放大。
#           依赖服务器 f36c1aebd 那版 jar(本版无后端接口变化,老 jar 也能开界面)。
# 1.0.34 = (2026-12-07:整站前端重打,原生壳未改 —— 合并云端 origin/main 后的新版前端 + 手机端新功能):
#           ① 「混料完成确认」新页面:列出已提交未确认的混料单,点确认 → 确认人记成当前账号、该单从列表消失
#              (提交混料单时不再写确认人);② 「混料记录扫码」新页面:扫半成品标识卡二维码反查混料记录详情;
#           ③ 半成品标识卡改版(第一行混料编号、第二行 工单号#行号);④ 扫码混料「已完成单据」可直接补打标识卡;
#           ⑤ 合并云端 11 个提交(质量单据分章节签名 / 样品管理 / 生产过程隐藏 7 项记录类面板 / 出货检验审批后生成)。
#           依赖服务器 2026-12-07 那版 jar(/px/mix/unconfirmed、/px/mix/confirm、/px/mix/bySemi、SEMI_LABEL 打印类型)。# 1.0.33 = (2026-12-01:整站前端重打 —— 其他领料/其他退料的「部门」):
#           ① 手机「其他领料 / 其他退料」新增**部门下拉**:默认 = 登录人在组织架构里的部门
#              (接口 /px/mobilePick/myDept),候选 = 组织架构全部部门,可改;
#           ② 单据「人」的写法跟着改:只写姓名,经手人编码交给后端按员工档案解析(不再塞姓名);
#           ③ 顺带带上同批已提交的选单窗/文档列表前端改动。
#           纸面「领料部门」的修复是**后端**的(不需要换 APK);本包是手机端能选部门的那一半。# 1.0.32 = 本版(2026-12-01:整站前端重打,原生壳未改 —— 生产退料单纸面):
#           ① 「订单号」列带上 `工单号#行号`(退料单头本来就有,前端没透传);
#           ② 「领料部门」印原领料单选的部门(后端改为回台账取,不再印账号名 jxg)。
#           后端部分随服务器 jar 生效,前端部分(订单号透传)在这个包里。# 1.0.31 = 本版(2026-12-01:整站前端重打,原生壳未改 —— 修「扫码后报 物料 20261130 不在本单明细里」):
#           手机端「生产领料单」扫码处理把**批号**当成了原始码再解析一遍(code 变成 20261130),
#           于是扫完就报「不在本单的领料明细里」,点「查询」才正常(还会丢码里的批号)。
#           现在把整串原始码交给 scanMaterial,由它解析 编码/批号/每箱数量。# 1.0.30 = 本版(2026-11-30:整站前端重打,原生壳未改 —— 领料部门默认取**组织架构**里的部门):
#           ① 默认值 = 登录人在组织结构(系统功能→组织架构)里所属的部门。
#              上一版后端读错表(读的是金蝶部门档案 bs_dept),jxg 等账号一律取不到 ⇒ 纸面空白;
#           ② 「领料部门」下拉的候选也改成组织架构里的部门(下拉里一定有自己那个);
#           ③ 改完即时落库,纸面(含补打印)与提交后的生产领料单头都跟着变。
#           依赖后端 2026-11-30 17:46 那版 jar(/px/mobilePick/depts、/px/mobilePick/dept)。
# 1.0.29 = 30(2026-11-30:整站前端重打 —— 生产领料单带上**领料部门**:手机端抬头可下拉、
#           纸面/补打印/提交后的单头都用它;下拉值按部门 id 取,避免部门编码重号串名。
# 1.0.28 = 29(2026-12-02:整站前端重打,原生壳未改 —— 手机扫码三件事:
#           ① 生成工单领料/退料单**扫工单码先选**「组装领料 / 混料领料」,只建选中的那一种(不再一次两张);
#           ② 物料码里的**批号/数量**显示出来并连带出仓库(纯展示),扫到的那批这次不领 ⇒ **标黄**;
#           ③ 生产领料数量默认=需求数量,其他领料/生产退料/其他退料默认 0,都不再带强制小数。
#           取证 tools/archive/_mobile-pick-kind-qty-20261202/ 与 _mobile-codeinfo-20261202/)。
# 1.0.27 = 28(2026-12-02:整站前端重打,原生壳未改 —— **手机端只留「手机扫码」**:
#           落地页 = /m 图标首页(生产扫码登记 8 块 + 实验室记录手机登记 3 块,一块一张面板),
#           抽屉第一屏直接平铺全部面板带图标(不再两点下钻)、顶栏搜索只在手机扫码内、
#           常驻页签「手机扫码」;电脑端零改动。判定 ?mobile=1|0 > localStorage > 原生壳 > 手机 UA。
#           取证 tools/archive/_mobile-scan-home-20261202/)。
# 1.0.26 = 27(2026-11-19:整站前端重打,原生壳未改 —— 合并 origin/main 后的新版前端:
#           研发样品链(样品进度跟踪只读页、外部开发样品单编号＝账号-年月日-序号 / 加「附件」行、
#           客户名称手填新客户并建档打标记、样品开发单删除行二次确认)+ 产品信息表新版式
#           (立项编号/立项名称、产品整体尺寸拆三格、5 标签 10 语种译名)。
# 1.0.25 = 26(2026-11-18:整站前端重打,原生壳未改 —— 合并 origin/main 后的新版前端:
#           混料领料/扫码混料改按《混料物料清单》取数、工艺清单归档同步基础数据清单
#           (组装/混料物料清单)、出货检验表观选单准入改为「进入末道工序」、
#           排单计划「未完成总数」改为「工序未报工量」)。
# 1.0.24 = 25(2026-11-19:整站前端重打,原生壳未改 —— 「手机扫码 · 其他退料」的退料仓库
#           改成现场可选:扫到物料就出「退到仓库」下拉(默认库存行所在的仓,可改),
#           手选后粘住、提交/清空复位;下拉排掉停用仓;其他领料仍固定按库存所在仓)。
# 1.0.23 = 24(2026-11-18:整站前端重打 —— 生产退料提交只生成【草稿】(不再自动审批),
#           确认框改成「生成生产退料单(草稿),等仓管审核后库存才增加」)。
# 1.0.22 = 23(2026-11-18:整站前端重打,原生壳未改 —— 修「生产退料扫组装/混料二维码都跳混料明细」:
#           明细页的单据标识从 ref 一次性取值改成 computed 跟随路由 + watch 重取(query 变了但
#           keep-alive 复用实例时不再停在上一张单);其他领料/退料明细页同样补了切单 watch)。
# 1.0.21 = 22(2026-11-18:整站前端重打 —— 其他领料/其他退料的**单据明细页**
#           抬头与明细照「生产领料」补齐:抬头多出 业务类型/经手人/审核人/行数/金额合计/备注,
#           明细每行摊开 物料编码/规格型号/计量单位/批号/仓库 + 数量(有金额再给金额);
#           顺带带上生产退料「扫码到明细行再扫物料码退料」两页版(1.0.20 之后的前端改动)。
# 1.0.20 = 21(2026-11-17:整站前端重打 —— 扫码混料改成与「生产领料」同构的**两页**:
#           列表页(查询单据 + 扫工单码定位 + 未完成/已完成两组)→ 明细页,扫物料码**解锁**→ 电子秤取数→
#           点「确认」写入;**全部物料确认完毕才可提交**;提交后自动打印并跳只读明细(可补打印)。
#           后端新增 /px/mix/open、/px/mix/task、/px/mix/scanMaterial,确认改覆盖写入,提交加全项闸门)。
# 1.0.19 = 20(2026-11-17:整站前端重打 —— 退料作业改成「弹窗到明细里扫码」+ 可退单据分组可展开收起;
#           扫工单码弹窗选组装/混料,扫领料单码直接跳)。
# 1.0.18 = 19(2026-11-17:生产退料可扫码退料 + 版面与生产领料对齐;其他扫描页顶栏统一;
#           扫工单码弹窗选组装/混料、扫领料单纸面码直接跳)。
# 1.0.17 = 18(领料单纸面码第 4 段标记 @A/@M 定位到对应那张单)。
# 1.0.16 = 17(组装+混料两张单都自动出纸 / 标题带(组装)(混料) / 二维码带 @A@M)。
# 1.0.15 = 16(整站前端重打 —— 采购入库单多仓库/多仓拆分等)。
# 1.0.12 = 13 / 1.0.11 = 12 / 1.0.10 = 11 / 1.0.9 = 10 / 1.0.8 = 9 / 1.0.7 = 8(更早)。
# 本项目每次出包必须升版本名和 versionCode，签名必须与上一版同一把钥匙
# (debug.keystore 随仓库保留,丢了就只能卸载重装)。
$versionCode = 69

# 在删除中间文件、构建前端或签名前拦截。即使本机没有旧 APK，也不能复用已登记的版本。
$releases = Join-Path $proj 'releases'
$manifest = Join-Path $releases "$version.json"
$out = Join-Path $dist ("yinjia-mes-{0}.apk" -f $version)
if ((Test-Path -LiteralPath $out) -or (Test-Path -LiteralPath "$out.idsig") -or (Test-Path -LiteralPath $manifest)) {
  throw "版本 $version 已出包或已登记，禁止覆盖。请同时递增 version 和 versionCode。"
}
foreach ($file in Get-ChildItem -LiteralPath $releases -Filter '*.json' -File) {
  $prior = Get-Content -Raw -Encoding UTF8 -LiteralPath $file.FullName | ConvertFrom-Json
  if ([version]$version -le [version]$prior.version -or $versionCode -le [int]$prior.versionCode) {
    throw "版本名和 versionCode 须分别大于 $($prior.version) 和 $($prior.versionCode)。"
  }
}
$zxing = Join-Path $proj 'libs\zxing-core-3.5.3.jar'
if (-not (Test-Path $zxing)) { throw "缺少 ZXing:$zxing(可从 Maven Central 下 core-3.5.3.jar)" }

Write-Host '[1/7] 准备前端产物(assets/www)'
if ($WebDist) {
  $www = (Resolve-Path -LiteralPath $WebDist).Path
} else {
  $frontend = Join-Path $root 'frontend'
  & npm.cmd --prefix $frontend run build -- --mode android --outDir ../android/dist/web --emptyOutDir
  if ($LASTEXITCODE -ne 0) { throw '前端构建失败，停止出包' }
  $www = Join-Path $dist 'web'
}
if (-not (Test-Path -LiteralPath (Join-Path $www 'index.html') -PathType Leaf)) {
  throw "前端目录缺少 index.html：$www"
}
if ((Get-ChildItem -LiteralPath $www -Recurse -File -Include 'NotoSansSC*.ttf','materialLabelPdf*.js') -or
    (Get-ChildItem -LiteralPath $www -Recurse -File -Filter '*.js' | Select-String -SimpleMatch 'materialLabelPdf.js' -List)) {
  throw '检测到采购材料标签 PDF 或字体，请用 --mode android 重新构建'
}
if (Test-Path -LiteralPath $build) {
  $dir = Get-Item -LiteralPath $build -Force
  if ($dir.FullName -ne [IO.Path]::GetFullPath($build) -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw "拒绝清理异常构建路径 $build"
  }
  Remove-Item -LiteralPath $dir.FullName -Recurse -Force
}

Write-Host '[2/7] 清理 + 资源编译(aapt2 compile)'
New-Item -ItemType Directory -Force -Path $build, (Join-Path $build 'gen'), (Join-Path $build 'classes'), (Join-Path $build 'dex') | Out-Null
& "$bt\aapt2.exe" compile --dir (Join-Path $app 'res') -o (Join-Path $build 'res.zip')
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile 失败' }

Write-Host '[3/7] 资源链接 + 生成 R.java(aapt2 link)'
& "$bt\aapt2.exe" link -o (Join-Path $build 'base.apk') -I $androidJar `
  --manifest (Join-Path $app 'AndroidManifest.xml') `
  -R (Join-Path $build 'res.zip') `
  --java (Join-Path $build 'gen') `
  --min-sdk-version 24 --target-sdk-version 34 `
  --version-code $versionCode --version-name $version --auto-add-overlay
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link 失败' }

Write-Host '[4/7] 编译 Java(javac)'
$sources = @()
$sources += (Get-ChildItem (Join-Path $app 'src') -Recurse -Filter *.java | Select-Object -ExpandProperty FullName)
$sources += (Get-ChildItem (Join-Path $build 'gen') -Recurse -Filter *.java | Select-Object -ExpandProperty FullName)
& "$javaHome\bin\javac.exe" -encoding UTF-8 -source 8 -target 8 -nowarn `
  -bootclasspath $androidJar -classpath $zxing -d (Join-Path $build 'classes') $sources
if ($LASTEXITCODE -ne 0) { throw 'javac 失败' }

Write-Host '[5/7] 转 dex(d8)'
$classes = (Get-ChildItem (Join-Path $build 'classes') -Recurse -Filter *.class | Select-Object -ExpandProperty FullName)
& "$btD8\d8.bat" --lib $androidJar --min-api 24 --release --output (Join-Path $build 'dex') $classes $zxing
if ($LASTEXITCODE -ne 0) { throw 'd8 失败' }

Write-Host '[6/7] 合成 APK + 对齐(zip / zipalign)'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$apk = Join-Path $build 'base.apk'
$zip = [System.IO.Compression.ZipFile]::Open($apk, 'Update')
$entry = $zip.CreateEntry('classes.dex', [System.IO.Compression.CompressionLevel]::Optimal)
$fs = $entry.Open()
$dexBytes = [System.IO.File]::ReadAllBytes((Join-Path $build 'dex\classes.dex'))
$fs.Write($dexBytes, 0, $dexBytes.Length)
$fs.Dispose()
# ⚠ 前端资源不能交给 `aapt2 link -A`:实测 Windows 下它把条目名写成
#   `assets/www\assets\xxx`(反斜杠),WebView 按 `file:///android_asset/www/index.html`
#   找不到 ⇒ 白屏。这里自己按 POSIX 分隔符塞进 zip,条目名一定是 `assets/www/...`。
$wwwFiles = Get-ChildItem $www -Recurse -File
foreach ($f in $wwwFiles) {
  $rel = $f.FullName.Substring($www.Length).TrimStart('\', '/').Replace('\', '/')
  $e = $zip.CreateEntry("assets/www/$rel", [System.IO.Compression.CompressionLevel]::Optimal)
  $s = $e.Open()
  $bytes = [System.IO.File]::ReadAllBytes($f.FullName)
  $s.Write($bytes, 0, $bytes.Length)
  $s.Dispose()
}
Write-Host ("      已写入前端资源 {0} 个文件(assets/www/…)" -f $wwwFiles.Count)
$zip.Dispose()

& "$bt\zipalign.exe" -f 4 $apk (Join-Path $build 'aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'zipalign 失败' }

Write-Host '[7/7] 签名(apksigner + debug keystore)'
$ks = Join-Path $proj 'debug.keystore'
if (-not (Test-Path -LiteralPath $ks -PathType Leaf)) { throw '缺少原签名文件，禁止生成不同证书的安装包' }
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$signed = Join-Path $build 'signed.apk'
$receipt = Join-Path $build 'release.json'
& "$bt\apksigner.bat" sign --ks $ks --ks-pass pass:android --key-pass pass:android `
  --out $signed (Join-Path $build 'aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'apksigner 签名失败' }
$cert = & "$bt\apksigner.bat" verify --print-certs $signed
if ($LASTEXITCODE -ne 0 -or -not ($cert -match 'SHA-256 digest: b455080b69046052887e6c5d5afe8dd2472b2d5f873f91479d75cd5d97159cbc$')) {
  throw '签名校验失败或证书与已发布版本不同'
}
& "$bt\zipalign.exe" -c 4 $signed
if ($LASTEXITCODE -ne 0) { throw '签名包对齐校验失败' }
$info = & "$bt\aapt2.exe" dump badging $signed
if ($LASTEXITCODE -ne 0 -or -not $info[0].Contains("name='com.yinjia.mes.app' versionCode='$versionCode' versionName='$version'")) {
  throw 'APK 包名或版本不符'
}
& node (Join-Path $proj 'apk-release.mjs') $version $versionCode $signed $www $receipt
if ($LASTEXITCODE -ne 0) { throw '资源比对或生成清单失败' }

# File.Move 的双参数重载拒绝覆盖，防止检查之后同名文件被其他进程创建。
[IO.File]::Move($signed, $out)
if (Test-Path -LiteralPath "$signed.idsig") { [IO.File]::Move("$signed.idsig", "$out.idsig") }
[IO.File]::Move($receipt, $manifest)

$size = [Math]::Round((Get-Item $out).Length / 1KB, 1)
Write-Host ""
Write-Host ("APK : {0}  ({1} KB)" -f $out, $size)
Write-Host ("签名: debug.keystore(自签名,可直接侧载;上架需换正式签名)")

if ($Install) {
  $adb = Join-Path $sdk 'platform-tools\adb.exe'
  Write-Host '[安装] adb install -r'
  & $adb install -r $out
}
