# 供应商自助改密(2026-12-08)

用户口径:**「供应商打印需要供应商可以自己登录修改密码」**

## 一、先核实的既有能力(不是本次新做的)

供应商账号**本来就**能自己登录、自己改密,链路 2026-10-24 起就有(commit `312a0539b`):

| 环节 | 实现 |
|---|---|
| 账号 | 独立表 `yj_supplier_account`(不属 `yj_user`),口令 `password_hash` 在自己表里 |
| 登录 | 登录页同一个登录框 → `AuthController.login` 先查 `yj_user`、查不到再 `SupplierPortalService.authenticate` |
| 会话 | `supplierCode` + `visiblePanels=[SUPPLIER_PU_ORDER]`,其余权限清空;`SupplierPortalGuardFilter` 把 /api 收口到门户接口 |
| 改密 | `AuthController.changePassword` → `isSupplierAccount` 命中则走 `SupplierPortalService.changePassword`(原密码校验/≥6 位/新旧不同);过滤器白名单已放行 `/api/auth/changePassword` |
| 入口 | 供应商顶栏姓名下拉 →「修改密码」(`layout/ChangePwdDialog.vue`) |

生产库现状(2026-12-08 查):`HSDZ_MES` 有 2 个供应商账号(`kbl01` / `YJ-YFHX`),都带口令、都有登录记录(最后 2026-11-09);
`kbl01` 那次是采购部在 13:45:15 重置口令、13:45:25 立刻登录 —— 正是"供应商忘了密码只能找采购部"的现场。

## 二、本次真正修掉的两件事

### 1) 供应商顶栏把「修改密码」做成常驻入口

以前只藏在姓名下拉里,外部供应商不会去点自己的名字。现在顶栏常驻一颗带钥匙图标的「修改密码」
(下拉里那一项照旧保留,与内部账号顶栏同一口径)。

### 2) 改完密码后登录页盖一个红色「页面脚本异常（异步）」框(真 bug)

**症状**:供应商点「确定」改密 → 提示成功 → 跳登录页,同时页面底部(视口下方)画出一块红色

```
页面脚本异常（异步）Request failed with status code 403        [重新加载]
```

**根因链**(ego + CDP 抓到的真实请求):

1. `ChangePwdDialog.submit()` 成功后 `user.logout()` → `supplierCode`/`token` 立刻清空;
2. `PortalLayout` 的供应商分支 `v-else-if="isSupplier"` 立即不再命中,而跳转 `/login` 还没完成
   ⇒ 这一瞬挂上了**内部账号的整条壳**(TopBar / LeftNav / TabsBar);
3. TopBar 一挂就拉 `/api/sys/menu/nodes`、`/api/portal/notice/list?type=todo|alarm|dev`、
   `/api/portal/message/list`,面板同时重取 `/api/px/getPanelConfig?panelCode=SUPPLIER_PU_ORDER`;
   此刻令牌已清 ⇒ **全部 403**(实测抓到 6~7 条);
4. `core/request.js` 对 401/403 只做「登出 + `location.hash='#/login'`」,**Promise 仍 reject**;
   调用方没接 ⇒ `unhandledrejection` ⇒ `index.html` 的 `showFatal()` 画出那块红框。

**改法**:`PortalLayout.vue` 把内部壳的分支从 `v-else` 改成 `v-else-if="user.isLogin"`,并补一个空档分支
(`.portal-logout`:不渲染任何会取数的壳)。没登录就什么都不挂 ⇒ 没有请求、没有 403、没有红框。

> 红框本身是 `index.html` 里"白屏可视化"的兜底,不是空穴来风:它暴露的是一次真实的 403。
> 没有把 `unhandledrejection` 的 401/403 过滤掉 —— 那会把同类真问题一起藏起来。

## 三、验证(可复跑)

### API 闭环(测试账套 YJ_TEST,跑完自动删账号)

`node tools/archive/_supplier-self-pwd-20261208/api-e2e.mjs`

- 建临时账号 → 供应商登录(拿到 `supplierCode` + `visiblePanels=[SUPPLIER_PU_ORDER]`);
- 错原密码 / 太短 / 新旧相同 → 分别 409 / 400 / 400;
- 正确改密 200 → **旧口令登录 409「用户名或密码错误」**、**新口令登录 200**;
- 新会话 `/api/supplier/portal/me`、`/orders` 200,`/api/sys/menu/tree` 仍 403;
- 删除账号后列表为空(`RESULT: PASS`)。

### 界面闭环(ego,5173 源码版)

脚本:`tools/archive/_supplier-self-pwd-20261208/ego/round-{02,03,11,12,13}.mjs`

| 截图 | 内容 |
|---|---|
| `r02-supplier-home.png` | 供应商登录后落地 `/scm/supplierPrint`(只有一条顶栏) |
| `r03-dropdown.png` / `r03-dialog.png` | 姓名下拉三项;改密弹窗(原密码/新密码/确认) |
| `r13-bar-with-pwd.png` | **本次新增**:顶栏常驻「修改密码」 |
| `r13-dialog.png` | 从顶栏按钮打开的改密弹窗 |
| `r13-new-pwd.png` | 改密后用新口令重新登录、仍落在供应商采购打印 |
| `r06-new-pwd-ok.png` | 改密后新口令登录(修红框前的对照轮) |

复跑前先建号:`node tools/archive/_supplier-self-pwd-20261208/create-account.mjs 0101`;
跑完清理:`node tools/archive/_supplier-self-pwd-20261208/cleanup.mjs`。

### 修前 / 修后

- 修前(round-11):改密后 `fatal="页面脚本异常（异步）Request failed with status code 403"`,
  `netErrs` = `/api/sys/menu/nodes`、`/api/portal/notice/list`×3、`/api/portal/message/list`、
  `/api/px/getPanelConfig`×2,`rej` 里 axios `config.url=/px/getPanelConfig`。
- 修后(round-12 / round-13):同样流程 `fatal=null`,`netErrs=[]`,`rej=[]`。

### 构建与单测

- `npm run build` 通过(37 s,`dist/assets/PortalLayout-*.js` 重新生成)。
- `npm test`:**3 个文件 5 条既有失败**(`railStatusTabs` / `recordSheetConfigs.livedb` / `selfmade`),
  与本次改动无关(本次只动 `frontend/src/layout/PortalLayout.vue`;这些文件在 HEAD 上同样红)。

## 四、没做 / 待确认

1. **未部署**:服务器(36.140.66.163:8090)仍是旧包,供应商看到的还是"藏在姓名下拉里 + 改完冒红框"那一版;
   部署要走 `deploy/winrm/deploy_src.py --app-only` + 台账(本次未执行)。
   `backend/src/main/resources/static` 也**未同步**(仓库跟踪该目录,是本机 8090 与部署包的前端来源)。
2. **忘记密码自助重置**:没做 —— 没有短信/邮箱通道,重置只能走采购部的「重置密码」按钮。
3. **首次登录强制改密**:没做(当前由供应商自愿改)。
4. **改密后旧令牌**:令牌里没有口令版本号,改密只登出当前会话,其它设备上的旧令牌仍然有效 —— 要做需给
   `/auth/me` 一类请求加口令版本校验,属另一件事。

## 五、数据清理

测试账套 `HSDZ_MES_TEST` 的临时账号 `supui0101` 已删除(删除接口 200、按关键字复查 0 行);
正式库 `HSDZ_MES` 未写入任何数据(只做了只读查询)。
