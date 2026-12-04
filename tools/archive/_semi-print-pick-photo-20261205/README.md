# 半成品打印 / 半成品领料 / 自制料制程拍照 —— 验证取证(2026-12-05)

本目录是这三个新模块的**可复跑验证证据**:脚本按轮次编号(每轮一个新文件,不覆盖),
截图是各轮实际结果。跑法见文末。

## 目录

| 文件 | 内容 |
|---|---|
| `ego/round-01.mjs` | 第一轮:**5173(vite,新前端)+ 8090(旧 jar)** ⇒ 四张手机页/电脑面板**能渲染**、手机首页 14 块图标齐;接口 404 = 旧 jar 里没有新控制器(证明"页面在、接口待发版") |
| `ego/01..06-*.png` | 第一轮截图(空态 + 手机首页图标块) |
| `ego/round-03.mjs` | 第三轮:**8091 临时实例(新 jar 代码 + 新前端产物)**,用 8091 的登录表单真登录 → 带数据走查 |
| `ego/21..26-*.png` | 第三轮截图(半成品打印列表/单据、半成品领料、自制料列表/单据、电脑端记录面板) |
| `ego/round-04.mjs` | 第四轮:列表页显示 0 的**根因取证** —— 在页面上下文里直打接口,证明后端有数据、前端解包口径错 |
| `ego/round-05.mjs` `ego/31..33-*.png` | 第五轮:修完解包后复验(自制料列表、半成品领料今日记录已出数) |
| `ego/round-06.mjs` `ego/34-*.png` | 第六轮:绕缓存复验半成品打印列表(未打印 1 + 卡片内容全对) |
| `ego/api-smoke-8091.mjs` | 接口冒烟:称重 2 件 → 单据口径 → 未打印组 → 打印次数 → 扫码领走 → 件上回填领料单号 → 今日记录 → `SEMI_PICK_LIST` 查询 |
| `ego/api-selfmade-8091.mjs` | 接口冒烟:自制料单据清单 → 子批次两面锚点 → 按行上传图片 → **明细行回填** → 进度重算 → 删除(重拍)→ 列清空 |
| `ego/round-07.mjs` `ego/41-semi-label-preview.png` | **第二轮**:标签版式预览(照用户样张:六行 + 下划线 + 二维码右下,**无供应商**;数量行改重量)+ 首次跑重量码 |
| `ego/round-08.mjs` `ego/43-semi-print-doc-qr-weight.png` | **第二轮**:称重出的码 = `物料编码\|批次号\|重量`;领料按重量精确挑件(2.25 那张 → 2.25 那件);三种码(只编码 / 编码+批次 / 编码+批次+数量)扫回结果 |
| `ego/round-09.mjs` `ego/44-semi-print-batch-weighday.png` | **第三轮**:批次号 = 称重当天 `yyyyMMdd`、生产日期 = 称重当天;补打印后重量/批次/生产日期一字不变;扫标签按件批次精确命中 |
| `ego/round-10.mjs` `ego/45-semi-label-reprint-same-batch.png` | **第三轮**:模拟 12-20 补打印 → 纸上仍是 12-04 的批次/生产日期与第一次的重量 |

## 第三轮实际输出(摘)

```
22 半成品打印单据页
  kv  = 混料单号PL2612059001 / 工单号GD-2026-10-0221 #1 / 产品S阻垢炭棒滤芯 / 物料编码S031-1
        规格28*12*178 / 批次— / 单位支 / 投料合计3.75 / 件数2 / 件重合计3.75
  lines = 第1件 已领 BLL2612030001 1.5支 补打
          第2件 未打印 2.25支 打印 撤回
  autoPrintChecked = true
25 自制料拍照单据页
  拍照进度 0/3 件 · 1/6 张;当前件「第1件 PVERIFY-01-1 请拍正面」;按钮 拍照 / 重拍
  子批次行:1 PVERIFY-01-1 拍了一半 / 2 PVERIFY-01-2 未拍 / 3 PVERIFY-01-3 未拍
26 电脑端 半成品领料记录(SEMI_PICK_LIST)
  列 = 单据编号/序号/半成品编码/半成品名称/规格型号/计量单位/批次号/重量/混料单号/工单号/
       工单行号/二维码内容/备注/领料人/领料时间   ← 15 列全出
  行 = BLL2612030001 1 S031-1 S阻垢炭棒滤芯 28*12*178 支 1.5 PL2612059001 GD-2026-10-0221 1 ... admin 2026-12-03 18:46:18
```

接口冒烟(第三/第四轮之间,8091):

```
weigh1 = {行id:1, 序号:1, 重量:1.5,  二维码内容:"S031-1", 件数:1}
weigh2 = {行id:2, 序号:2, 重量:2.25, 二维码内容:"S031-1", 件重合计:3.75}
open   = [{状态:"待打印", 件数:2, 未打印件数:2, 件重合计:3.75}]
printed= {行id:1, 打印次数:1}
pick.scan   = {匹配:true, 打印记录id:1, 重量:1.5, 混料单号:"PL2612059001"}
pick.submit = {单据编号:"BLL2612030001", 行数:1, 件重合计:1.5}
件上回填     = [{序号:1, 领料单号:"BLL2612030001"}, {序号:2, 领料单号:""}]
SEMI_PICK_LIST 查询 = {totalSize:1, 首行:{...15 列全对...}}
selfmade upload = {names:"verify-front.png"} → detail.after={正面照片:"verify-front.png", 已拍完:true}
```

## 造数与清理(AGENTS §5⑨)

验证用的临时数据全部**已删除**,清理后计数:混料表 0 行 / 打印表 0 行 / 领料表 0 行 /
自制料头 0 / 自制料行 0 / 验证附件 0。删除的临时单号:`PL2612059001`(混料单)、
`ZLVERIFY2601`(自制料制程记录)、`BLL2612030001`(半成品领料记录)。

## 环境与复跑

> ⚠ 三个模块的**后端**要重新打包才有效:8090 跑的是旧 jar(`target/yinjia-mes-backend-0.1.0.jar`),
> 里面没有本轮新增的 `SemiController` / `SelfmadePhotoController` ⇒ 直接打开页面会看到
> 「资源不存在:api/px/semi/...」。复跑前先 `mvn -o -DskipTests package` + 重启,或用下面的临时实例法。

```powershell
# 1) 临时实例(不动 8090):新后端 + 新前端产物,端口 8091
cd backend
& "D:\YINJIA-main\tools\apache-maven-3.9.9\bin\mvn.cmd" -o -DskipTests spring-boot:run "-Dspring-boot.run.arguments=--server.port=8091"
#   目标类里的前端产物换成新构建(仅 target/,不入库)
#   Remove-Item -Recurse backend/target/classes/static; Copy-Item -Recurse frontend/dist/* backend/target/classes/static/

# 2) 跑某一轮(每轮一个新文件)
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_semi-print-pick-photo-20261205/ego/round-03.mjs')"
```
