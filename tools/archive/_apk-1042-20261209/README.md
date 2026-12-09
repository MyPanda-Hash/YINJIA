# APK 1.0.42 / versionCode 43(2026-12-09 第二次出包)

> 用户口径:「重新打包修改后的内容」—— 把 1.0.41 之后(11:29 出完 1.0.41 到 13:01)提交的改动重新打进包。
> 产物:`android/dist/yinjia-mes-1.0.42.apk`(3,502,497 字节 / 3.34 MB,SHA-256
> `B41D7208F552F453B2F4634B420AB97F636AB20933DF9973220FCF389E36EF0E`)。

## 1. 本版带上的改动(`78e48c78e`(1.0.41)→ HEAD `31db0069e`,8 个提交)

| 提交 | 改动 |
|---|---|
| `666096cf4` | **生产工单「补工单」**:缺口 = 需求数量 − 已审核入库数量;补工单 = 新 GD 号 +「是否补工单 / 补工单来源工单号 / 来源行 id」,原单数量与销售订单占用不动;原单结案 = 入库 + 补产计划量 ≥ 排产(`PlangClose` / `ProcessTaskService` / 触发器三处同源);删补工单时原单结案退回;门槛 = 有已审核入库单、无未审核入库单、无存活补工单、路线已审核;列表两列 + 权限词 `replenish` |
| `7e3b9d9c6` | 前端静态产物同步(补工单) |
| `62e7dddd9` | 扫码混料**配料批次号按物料批次组合复用**(同批次沿用同一个号、只加「第 N 锅」);最大混料重量 / 转速 / 物料水分输入即记住 |
| `12ddda953` | 前端静态产物同步(批次号复用 + 最大重量记住) |
| `cd692021c` | **最大混料重量改成只在页面内缓存(不写库)**:撤销 `/px/mix/weight` 与 `plang.混料最大重量`;`GET /px/mix/task` 收 `maxWeight`、`scanMaterial`/`save` 请求体带该值,服务端按现值算本批应投 |
| `bee4bcff5` | **自制料子批次「数量」+ 二维码**(`rd_selfmade_detail.数量` + `yj_field`),二维码 = `材料名#主批次#总数量`,查询页多回数量与整单总数量,导出与打印同格式 |
| `60743e36e` | 前端静态产物同步(自制料数量二维码 + 混料最大重量页面缓存) |
| `31db0069e` | 文档:自制料数量二维码 —— 8090 重建与实测记录 |

> 与 1.0.41 的一处**行为翻转**:1.0.41 说明里「最大混料重量落库 `plang.混料最大重量`」已于
> `cd692021c` 撤销(用户口径「不需要写库,只需要在页面内缓存」),本版按**页面内缓存**走。

## 2. 出包基线

1. 工作区 `git status` = **干净**(1.0.41 那轮的并发半成品已在 11:38~12:06 被各自提交);
2. `frontend/src` 最后改动 = `bee4bcff5`(12:06:09),其后 `60743e36e` 同步前端产物;
3. 出包前 `frontend/dist` 与 `backend/src/main/resources/static` 比对:**229 文件 / 0 失配 / 0 缺失**,
   入口 `assets/index-DmfyvQgb.js`;
4. 打进去的 = `frontend/dist`(与 HEAD 同一份构建)。

## 3. 验证(不需要手机的部分全绿)

| 项 | 结果 |
|---|---|
| 包信息(`aapt2 dump badging`) | `com.yinjia.mes.app`、**`versionCode=43`**、**`versionName=1.0.42`**、`minSdk 24`、`targetSdk 34`、label「银嘉MES」、launcher `MainActivity` |
| 签名(`apksigner verify --print-certs`) | 通过;`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` —— 与 1.0.41 **同一把钥匙** ⇒ 覆盖升级 |
| 对齐 | `zipalign -c 4` exit 0 |
| 体积/指纹 | **3,502,497 字节(3.34 MB)**,SHA-256 `B41D7208F552F453B2F4634B420AB97F636AB20933DF9973220FCF389E36EF0E` |
| 前端资源 | APK 内 `assets/www` **229 = dist 229,逐文件 SHA-256 全等(0 失配 / 0 缺失 / 0 多余)**、**0 反斜杠条目** |
| 入口 | `assets/www/index.html` → `assets/index-DmfyvQgb.js` |
| dex | 494,612 字节;`scanMulti / takePhoto / hasCamera / http://36.140.66.163:8090` 全在(壳代码未改) |
| 改动在包内 | `MobileMixDoc-BH2NfyFV.js` 含「最大混料重量 / 本批应投 / 上次配料批次号」;`WorkOrderList-DHsekaed.js` 含「补工单 / 补产 / replenish」;`selfmadeQty-YQqbvfIP.js` 含二维码分隔 `#`;`SelfmadeQuery-GuC8TrVx.js` 含「总数量」 |
| 自证脚本 | `node tools/archive/_apk-1042-20261209/verify-apk.mjs` ⇒ **`RESULT: PASS`** |
| 真机 | `adb devices` 为空 ⇒ 仍未真机验证;插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` |

## 4. 依赖(服务器侧,不在本包内)

本版三个功能都有**后端 + 库**的另外一半,服务器当前跑 `c079911d2`(部署台账 #123,12-09 00:21):

- 补工单:`WorkOrderReplenishService` 等 jar 代码 + `migrate-plang-replenish-cols-20261209.sql`、
  `migrate-plang-ja-guard-replenish-20261209.sql`、`migrate-wol-replenish-perm-20261209.sql`;
- 混料:批次号复用 / `maxWeight` 查询参数(`MixScanService`)+ `migrate-drop-mix-max-weight-20261209.sql`;
- 自制料:`QueryService` 数量回传 + `migrate-selfmade-qty-20261209.sql`(列 + `yj_field` + 译名)。

⇒ 只装 APK 不换 jar,补工单按钮、混料「本批应投」、自制料「数量/总数量」都不会出来。

## 5. 清理与文件

- `android/dist/` 删掉 1.0.41 一对,只留 1.0.42;`android/build/` 中间产物已清;
- `_bump-apk-1042.ps1`:版本改到 1.0.42 / 43(保 BOM、保行尾,可复跑审阅);
- `verify-apk.mjs`:逐文件 SHA-256 比对 APK 内 `assets/www` 与 `frontend/dist` + 本版 4 组改动标记。
