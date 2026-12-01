# 手机端只留「手机扫码」+ 进入即图标首页（2026-12-02）

> **用户口径**：「现在修改,手机端的前端只保留手机扫码模块的界面,并且进入界面就是这个界面,
> 并且每个面版的导航加入图标,方便工人操作。」
>
> **一句话结论**：手机端（APK / 手机浏览器）① 导航只剩「手机扫码」一支；② 落地页 = `/m` 手机扫码首页
> （分组 + 图标块，一块一张面板，一次点到）；③ 每块都有图标（抽屉里也带图标、第一屏平铺不再下钻）；
> **电脑端一个字节没变**（证据见 `round-02-desktop-dashboard.png`）。

## 1. 怎么判「是不是手机端」（`frontend/src/business/mobileMode.js`）

两份安卓包（`android/` 手搓壳 + `android-cap/` Capacitor 版）与网页 8090/5173 **共用同一份
`frontend/dist`**（见 `android-cap/README.md`）。若直接改菜单/路由，电脑端会一起被砍成扫码机。
⇒ 运行时判定，优先级从高到低：

| # | 判据 | 用途 |
|---|---|---|
| ① | URL `?mobile=1` / `?mobile=0`（写进 `localStorage.mes_mobile_mode`，后续刷新沿用） | 现场手机浏览器打开网页版；开发机 ego 验证；救急切回电脑端 |
| ② | `localStorage.mes_mobile_mode` 的上次显式指定 | 刷新后保持 |
| ③ | 原生壳 `window.YjNative` / Capacitor / `file://`（复用 `appConfig.isNative()`） | **APK 默认就是手机端** |
| ④ | 手机浏览器 UA（Android 手机 / iPhone / iPod；**刻意不含 iPad**） | 不做 APK 也能用手机扫码作业 |

## 2. 手机端发生了什么

| 位置 | 行为 | 代码 |
|---|---|---|
| 落地页 | `/`、`#/dashboard` 一律送回 `/m`；登录成功后直接进 `/m` | `router/index.js` 的 `redirect: () => …` + 守卫、`views/login/index.vue` |
| 首页 `/m` | 「生产扫码登记 8 / 实验室记录手机登记 3」两组图标块，顶栏显示姓名·工厂，一块 ≥92px | `views/mobile/MobileHome.vue` |
| 左栏（抽屉） | 只列「手机扫码」；**第一屏直接平铺全部面板**（带图标），不两点下钻；不显示「单据查询/新增单据」 | `layout/LeftNav.vue` |
| 顶栏搜索 | 只在手机扫码里搜（搜得到才点得进） | `layout/TopBar.vue` |
| 页签 | 常驻页签 = 「手机扫码」（关不掉）；关全部后回 `/m` | `stores/tabs.js` |
| 菜单裁剪 | 纯函数 `mobileNavTree` / `mobileSections`，清单仍取自菜单真源（`menus.js` + `yj_menu_node` 覆盖层） | `business/mobileNav.js` |

> 面板清单**没有第二份**：增删面板/改名/改图标仍然改菜单本身；这里只做视图裁剪，
> 权限过滤与左栏、路由守卫、后端 `requirePanelView` 同源（`visiblePanels`）。

## 3. 验证（可复跑）

脚本：本目录 `round-01.mjs`（桌面窗口，验落地页/图标/跳转）、`round-02.mjs`（CDP 设备模拟 390×844，
验手机竖屏排版/抽屉/页签）。

```powershell
# 先起服务:5173(vite 源码版)+ 8090(后端接口)
cd D:\YINJIA-main\frontend; npm run dev
cd D:\YINJIA-main; ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_mobile-scan-home-20261202/round-02.mjs')"
```

实测输出（节选，`admin` / 工厂 YINJIA-MES）：

| 验收项 | 实测 |
|---|---|
| 带 `?mobile=1` 登录后落地页 | `location.hash = #/m`，`document.title = 手机扫码 · YINJIA-MES` |
| 首页分组 | `生产扫码登记` 8 块 / `实验室记录手机登记` 3 块，**无图标块 = 0**，无横向滚动 |
| 抽屉 | 标题「手机扫码」、两组共 11 项、每项有图标（行高 46px）、`单据查询/新增单据` 不渲染 |
| 抽屉里别的模块 | 研发管理 / 生产计划 / 智能供应链 / 品质管理 / 系统管理平台 / 数据建模 / 设备维护 = **一个都没有** |
| 点「生产领料」 | `#/panelx/list/MOBILE_PICK`，页签 = `手机扫码 / 生产领料` |
| 手机端敲 `#/dashboard` | 被打回 `#/m` |
| 电脑端 `?mobile=0` | `#/dashboard` + 左侧 13 个一级目录（我的桌面…系统管理平台）原样 |
| 单测 | `node --test src/business/mobileNav.test.js src/business/mobileMode.test.js` → 16/16 通过 |

截图：`round-02-phone-home.png`（手机首页）、`round-02-phone-drawer.png`（抽屉）、
`round-02-phone-pick-list.png`（点进生产领料）、`round-02-desktop-dashboard.png`（电脑端对照）、
`round-01-mobile-home.png`（桌面窗口下的手机模式首页）。

## 4. 回滚

- 单机救急：`?mobile=0`（写盘，之后刷新都是电脑端）；要恢复自动判定：控制台
  `localStorage.removeItem('mes_mobile_mode')` 后刷新。
- 代码级回滚：`business/mobileMode.js` 的 `isMobileMode()` 直接 `return false` ⇒ 全站回到改动前行为
  （菜单/路由/页签的改动都会"无感"地走电脑端分支）。

## 5. 边界（别误判）

1. **APK 要重新打包**才带上本次改动（`frontend/build-apk.bat` 或
   `android-cap` 的 `npx cap copy android` + gradle）；已经装在工人手机上的旧 APK 里前端还是旧的。
2. **8090 里那份前端在 jar 内**（`BOOT-INF/classes/static`），本次**没有同步**静态产物
   （工作区当时有其它任务在改前端，直接整包同步会把别人的半成品一起带上）⇒
   要用 8090 看新界面，得按 §3 的"构建 + 同步 static + 换 jar"走一次。
3. 手机端**不硬拦**深链：`?mobile=1` 下直接敲 `/panelx/list/RD_APPROVAL` 仍能打开（路由守卫照旧按
   面板权限判）。"只保留手机扫码"体现在导航/搜索/落地页三处；若以后要"彻底禁止",
   在同一守卫里按手机扫码面板码白名单拦即可（另开任务）。
