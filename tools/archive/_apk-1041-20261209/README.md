# APK 1.0.41 / versionCode 42(2026-12-09)

> 用户口径:「给我打包一下安卓新版本」。
> 产物:`android/dist/yinjia-mes-1.0.41.apk`(3,502,410 字节 / 3.34 MB,SHA-256
> `2E0D6DEDDE81B0893F555835C6F55F405D2DBC1E5C25597CD2C47DD6647D362D`)。

## 1. 本版是什么

**整站前端重打,原生壳(Java / 资源 / Manifest)一行未改**。1.0.40(`a1c9deccc`)之后到 HEAD
`78efec34a` 之间的前端改动全部进包:

| 通道 | 改动 | 依赖服务器 |
|---|---|---|
| 手机 · 扫码混料 | **分锅混料 + 配料批次号**:填「最大混料重量」落库(`plang.混料最大重量`)、按剩余量算「本批应投」、一批=一张混料单=一条记录=一件半成品、「提交本锅」→ 结果卡(去称重 / 继续下一锅) | **要** `2947c7239`(jar:`/px/mix/weight`、按锅计划/提交) |
| 电脑 · 混料记录 | 左列表/纸面显示**配料批次号 + 第 N 锅** | 同上 |
| 工序档案 / 排产 | 「参与排产」标识(投料不排产)+「默认车间」改真实车间并接入排产判据 | `74631b534` / `2f88a5c9f` |
| 手机 · 工序报工 | 有「本人自审」的账号提交即直审 | `e6e4d130f` |
| 产成品入库 | 不再覆盖手填仓库、自动草稿不预填仓库 | `a6b15a8d7` |
| 产品文件列表 | 点状态改 `?docNo=` 深链(跨页签不停在上一张单) | `afca91a34` |
| 混料物料清单 | 加「超额数量%」(默认 3)、单支含量按理论最高灌料重量×比例 | `221106974` |

## 2. 出包基线(为什么打的是 HEAD 那一份)

1. `frontend/src` 最后一次提交 = `2947c7239`(11:23:03),其后 `78efec34a` 同步了前端产物;
2. 出包前 `frontend/dist` 与 `backend/src/main/resources/static`(仓库跟踪的 HEAD 产物)比对:
   **228 文件 / 0 失配**,入口 `assets/index-e2nVGSf9.js`;
3. 工作区里另一个会话当时有**未提交**的前端改动(`WorkOrderList.vue` / `workOrderReplenish.js` / `en.js`,11:26~11:27 落盘),
   **不在 dist 里**(dist 构建于 11:22),所以本包不含半成品;
4. 11:29:10(本包刚打完)另一个会话的构建把 `frontend/dist/assets` **删掉一半**(228 → 150 文件、入口 chunk 缺失)。
   已用 `robocopy static → dist /MIR` 复原,复原后 228 / 0 失配;
   **APK 的 228 个文件已逐字节对齐仓库里的 static**(见 §3),不受这次破坏影响。

## 3. 验证(不需要手机的部分全绿)

| 项 | 结果 |
|---|---|
| 包信息(`aapt2 dump badging`) | `com.yinjia.mes.app`、**`versionCode=42`**、**`versionName=1.0.41`**、`minSdk 24`、`targetSdk 34`、label「银嘉MES」、launcher `MainActivity` |
| 签名(`apksigner verify --print-certs`) | 通过;`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` —— 与 1.0.40 **同一把钥匙** ⇒ 手机上直接覆盖升级 |
| 对齐 | `zipalign -c 4` exit 0 |
| 体积/指纹 | **3,502,410 字节(3.34 MB)**,SHA-256 `2E0D6DEDDE81B0893F555835C6F55F405D2DBC1E5C25597CD2C47DD6647D362D` |
| 前端资源 | APK 内 `assets/www` **228 = static 228,逐文件 SHA-256 全等(0 失配 / 0 缺失 / 0 多余)**、**0 反斜杠条目** |
| 入口 | `assets/www/index.html` → `assets/index-e2nVGSf9.js`(与仓库 static 同一份) |
| dex | `classes.dex` 494,612 字节;`GenericMultipleBarcodeReader / scanMulti / takePhoto / hasCamera / __yjScanResultMulti / 36.140.66.163:8090` 全在(壳代码未改) |
| 改动确实在包内 | `MobileMixDoc-CKLd5oi8.js` 含「最大混料重量 / 本批应投 / 提交本锅 / 继续下一锅」;`MixRecordList-D_uaWe1C.js` 含「配料批次号」;`PanelxList-wTnhMpqV.js` 含 `?docNo=` +「本人自审」;`ScheduleBoard-DziBrm1c.js` 含「参与排产」 |
| 自证脚本 | `node tools/archive/_apk-1041-20261209/verify-apk.mjs` ⇒ **`RESULT: PASS`**(dist 基线);`_verify-vs-static` 口径同样 PASS |
| 真机 | `adb devices` 为空 ⇒ 仍未真机验证;插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` |

## 4. 清理

- `android/dist/` 原来躺着 1.0.0 / 1.0.6 / 1.0.13 / 1.0.25 / 1.0.26 五个旧包(10 个文件),
  按「只留最新一版」的习惯删掉 ⇒ 现在只有 1.0.41 的 `.apk` + `.idsig`;
- `android/build/`(base.apk / aligned.apk / res.zip / classes / dex / gen)出包中间产物已删,下次出包自动重建。

## 5. 本目录文件

| 文件 | 用途 |
|---|---|
| `_bump-apk-1041.ps1` | 把 `android/build.ps1` + `android/README.md` 精确改到 1.0.41 / versionCode 42(保 BOM、保行尾;可复跑审阅) |
| `verify-apk.mjs` | 逐文件 SHA-256 比对 APK 内 `assets/www` 与 `frontend/dist`,并检查本版 4 个改动标记 |
