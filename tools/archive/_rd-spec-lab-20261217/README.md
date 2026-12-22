# 规格书、产品分发和实验室汇总验证（2026-12-17）

本机测试工厂 YJ_TEST。本次没有数据库迁移，也没有重写历史规格书。两套本机数据库均无截图中的 T378。

| 验证项 | 结果 |
| --- | --- |
| 客户（项目）名称 | 产品信息表 PI-2026-11-0012 的 C-98 只有客户名称。手工引用后读取封面唯一输入框的 value，长度 14，与来源一致。[封面](bundle-cover.png)。[分发事务测试](RdSpecCustomerRollbackTest.txt)另用客户编码 A-32 验证草稿真实落库、旧单补空、手填项目优先、客户编码冲突和作废源单不带入、下游取数。 |
| 检验项目 | 在浏览器独立挂载真实的规格书组件，使用测试库标准库。点长度行的＋，直接选炭棒干重、出货重量。[首次插入](insert.png)及[删两行后重插](reinsert.png)均在尺寸和强度之间。[服务端事务测试](RdSpecOrderRollbackTest.txt)覆盖申请修改、修改审批通过、中插两项、提交、提交审批和列表回读，原行 id 保留。既有无行序单仍按原 id 读取。 |
| 加标水配置记录 | 从原单侧栏进入汇总表。选全部日期，SW-2026-10-0003 计入 1500 L。[按项目](water-project.png)点击项目进入明细，导出后用 xlsx 读回，配置明细和按测试项目各 1 行且配水量均为 1500。点击单号定位至原单 1/1。[中文](RD_SPIKE_WATER-zh-CN.png) · [英文](RD_SPIKE_WATER-en.png) · [日文](RD_SPIKE_WATER-ja.png) |
| 测试申请 | 原有汇总页复用 RD_DOM_TEST 权限。按上月筛选，11 月 6 张单中 3 张已作废，实际计入 3 张、2 个申请人分组（含未填）。[按单据](test-docs.png)勾选 DT-2026-11-0002，导出读回仅该单，点击单号进入原单 1/1。[中文](RD_DOM_TEST-zh-CN.png) · [英文](RD_DOM_TEST-en.png) · [日文](RD_DOM_TEST-ja.png) |
| 分发责任人 | 首次打开 C-98 的[分发弹窗](dispatch-owner.png)，出货检验计划表显示崔晓云（cxy）。取消关闭，没有实际分发。单测另验已有分工优先。 |

## 复跑

- 前端在 frontend 下运行 `npm test` 和 `npm run build`。本机无原生 SQLCMD，配置 `$env:YINJIA_SQLCMD_CONTAINER='mssql2019'` 后 3223 项通过。架构审计在修改前后均报告相同的 22 项历史跨层引用。
- JDK 25 在独立目录复制 backend 的 pom.xml 和 src 后执行 Maven 离线 package，不替换运行中的 8090。以下命令从仓库根目录运行，`$boot` 指向解包后的 BOOT-INF。两组 Java 验证使用本机测试库独立事务并强制回滚，每组各核对七表行数不变、随机临时单残留为零。

```powershell
$boot = (Resolve-Path '_scratch/rd-fixes-1217/bundle/BOOT-INF').Path
$out = (New-Item -ItemType Directory -Force _scratch/rd-fixes-1217/regression).FullName
$cp = "$boot/classes;$boot/lib/*"
javac -parameters -encoding UTF-8 -cp "$cp" -d $out tools/verify/MoldInspectionRollbackTest.java tools/verify/RdSpecCustomerRollbackTest.java tools/verify/RdSpecOrderRollbackTest.java
java -cp "$out;$cp" com.yinjia.mes.service.RdSpecCustomerRollbackTest --rollback-test-db
java -cp "$out;$cp" com.yinjia.mes.service.RdSpecOrderRollbackTest --rollback-test-db
```

- 本机 5173 为 Vite，代理到原有 8090。另用仓库 `tools/archive/_production-trace-20261214/_Preview.java` 运行新包的 classes 和 lib，限制回环地址 18147，跳过启动初始化、成本重算和定时任务，前端入口 `index-BLugyUPl.js`。
- 将本目录的 mjs 复制到新的临时目录，先运行 `ego-browser skill`。用 `ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/_scratch/ego-rd-20261217-1410/round-01.mjs')"` 逐轮替换路径和轮次。保留有效操作轮次，依赖本次本机样本、简体中文、登录工厂选中测试库和 2026 年 11 月日期区间。已登录可跳过 04。建议按 01、04、31–32、21–26、36、19–20、27、14–16、40、41 执行。导出的业务文件仅在临时目录读回，不归档。
