# APK 1.0.43 / versionCode 44(2026-12-09 第三次出包)

> 用户口径:「打包一下新的安装包」—— 把 1.0.42(`06d37deff`)之后对齐 origin/main 的整批改动重新打进包。
> 产物:`android/dist/yinjia-mes-1.0.43.apk`(3,519,262 字节 / 3.36 MB,SHA-256
> `9285BE09197BC9EBBAD98784109CDF5729A335F634D50F18053B44ED79294F77`)。

## 1. 本版带上的改动(`06d37deff` → HEAD `d8f2c7c9d`:47 个提交,17 个动前端)

| 提交 | 改动 |
|---|---|
| `acdd161ab` / `00a363e6c` | **批次号改「日期-序号」**(`yyyyMMdd-NN`):按**不同物料编码**取号(不同物料可以是同一个号)、打印与生单共用一个号池;号落明细行,单头只在整单只有一个物料时带;作废号回收只数存活行 |
| `d034ef613` | **来料检验单「跳检审核」** + 明细「不合格率 / 是否全部入库」:不填合格数量直接审核、整单全数进采购入库(生产加急),入库行按「是否全部入库」决定实收数量 |
| `e15b019ad` / `78d5cdff1` / `11167d2ba` / `e13a9b24b` / `566afa0cc` / `f6bf72db9` | **历史送货单打印**整条重做:选单 → 弹窗填「每箱数量 / 批次号」→ 打印,下方打印记录可**补打**;合单的一批单一起打;**双击行**进入打材料码(去掉了采购订单跳转链接) |
| `f019151b8` / `3d2506da1` / `d708a71ab` | **打印纸型可调**(自动 / 纵向 / 横向 / 联单)+ 全版式打印基线(`@page` 钉纸型、线宽 / 字号 / 纯黑);打印订单无金额弹窗补备注列 |
| `f73ea4b03` / `6df6be606` / `2d2424ac1` | **混料**:同一物料一锅只能一个批次(不同批次拆锅编号)、分锅提示与后端拦截对齐;配料批次号只在同一天内复用(跨天取新号、流水超 99 加位) |
| `dfbd5468f` / 其他 | 前端产物重建 + en 词条并集补 51 条;合并 origin/main 22 / 39 个远端提交 |

## 2. 出包基线

1. 工作区 `git status` = **干净**,`main` 与 `origin/main` 已对齐,HEAD = `d8f2c7c9d`;
2. `frontend/src` 最后改动 = `d8f2c7c9d`(15:14:37,文件 15:13:52),`frontend/dist` 构建于 **15:14:23**;
3. 出包前 `frontend/dist` 与 `backend/src/main/resources/static` 比对:**233 文件 / 0 失配 / 0 缺失**,
   入口 `assets/index-B6ha8UpL.js`(与 HEAD 提交里的 static 同一个入口);
4. 打进去的 = `frontend/dist`(与 HEAD 同一份构建)。

## 3. 验证(不需要手机的部分全绿)

| 项 | 结果 |
|---|---|
| 包信息(`aapt2 dump badging`) | `com.yinjia.mes.app`、**`versionCode=44`**、**`versionName=1.0.43`**、`minSdk 24`、`targetSdk 34`、label「银嘉MES」、launcher `MainActivity` |
| 签名(`apksigner verify --print-certs`) | 通过;`CN=Yinjia MES Debug`,SHA-256 `b455080b…9cbc` —— 与 1.0.42 **同一把钥匙** ⇒ 覆盖升级 |
| 对齐 | `zipalign -c 4` exit 0 |
| 体积/指纹 | **3,519,262 字节(3.36 MB)**,SHA-256 `9285BE09197BC9EBBAD98784109CDF5729A335F634D50F18053B44ED79294F77` |
| 前端资源 | APK 内 `assets/www` **233 = dist 233,逐文件 SHA-256 全等(0 失配 / 0 缺失 / 0 多余)**、**0 反斜杠条目** |
| 入口 | `assets/www/index.html` → `assets/index-B6ha8UpL.js` |
| dex | 494,612 字节;`scanMulti / takePhoto / hasCamera / http://36.140.66.163:8090` 全在(壳代码未改) |
| 改动在包内 | `SupplierDeliveryNotePrint-BS6fjOJ8.js` 含「每箱数量 / 打印记录 / 补打」;`PanelxList-D_x93E9h.js` 含「纸型 / 联单 / 跳检审核」;`MobileMixDoc-Bx3WYcxz.js` 含「本锅 / 最大混料重量」 |
| 自证脚本 | `node tools/archive/_apk-1043-20261209/verify-apk.mjs` ⇒ **`RESULT: PASS`** |
| 真机 | `adb devices` 为空 ⇒ 仍未真机验证;插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` |

## 4. 依赖(服务器侧,不在本包内)

- 部署台账最新:#130(2026-12-15)换 jar,ref = **`e13a9b24b`**;入口 `index-Bi3tz_3t.js`;
  #131 只补库迁移(`yj_batch_no_seq` 号池),**未换 jar、未动前端**;
- 本包前端已到 HEAD `d8f2c7c9d` ⇒ 比服务器上的 jar 新一大截:
  送货单「弹窗填每箱数量/批次号 + 打印记录 + 双击行」、打印纸型、跳检审核、混料拆锅都需要**更新的 jar 与迁移**,
  只装 APK 不换 jar 会缺接口(台账 #128 那次还因 WinRM 502 只跑了库迁移,部署时先探测再跑)。
- 建议部署顺序:`git push` → `deploy/winrm/run_migrations.py`(按 `tools/db-migrations.txt` 缺口)→
  `deploy/winrm/deploy_src.py --ref <已推送 SHA>` → 按台账规范记账。

## 5. 清理与文件

- `android/dist/` 删掉 1.0.42 一对,只留 1.0.43;`android/build/` 中间产物已清;
- `_bump-apk-1043.ps1`:版本改到 1.0.43 / 44(保 BOM、保行尾,可复跑审阅);
- `verify-apk.mjs`:逐文件 SHA-256 比对 APK 内 `assets/www` 与 `frontend/dist` + 本版 3 组改动标记。
