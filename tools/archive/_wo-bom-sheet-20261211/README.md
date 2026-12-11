# 工单物料表(组装 / 混料)扫码与打印 —— 取证包

2026-12-11 · 方案 `docs/plans/2026-12-11-工单物料表扫码与打印-实施方案.md`
实现契约 `docs/development/工单物料表扫码与打印-20261211.md`

## 这个目录里有什么

| 文件 | 用途 |
|---|---|
| `Q.java` | 一次性 SQL 探针(核对 `plang` 列、半成品 `**TB` 标记、混料清单覆盖、`wo_bom` 临时工单) |
| `_apply-table-sheet.ps1` / `_patch-identity-row.ps1` | 给两份打印代理加 `Send-TableSheetToPrinter` 的补丁脚本(记录改了哪几段) |
| `_before-deploy.ps1` / `_before-tools.ps1` | 改动**前**的两份代理原文(对比用) |
| `_smoke-table-sheet-*.ps1` / `_gen-smoke-table-sheet.ps1` | 从两份代理里按函数边界抽出渲染函数、用样例载荷落 PDF 的冒烟脚本 |
| `_smoke-dispatch-*.ps1` / `_gen-smoke-dispatch.ps1` | 分派回归:`版式=A4_TABLE` → 新纸面;老 `纸面` → 混料表;无 `纸面` → 领料单 |
| `_test-asm.pdf` / `_test-asm-14rows.pdf` / `_test-asm-70rows.pdf` + `_test-*.png` | 代理端出纸样张(12 行 1 页 / 14 行长文 2 页 / 70 行 2 页,`drawnRowIdx` 与行数相等) |
| `_pdf2png.ps1` | 把 PDF 逐页渲染成 PNG(WinRT,本机无 pdftoppm/gs) |
| `_check-i18n.mjs` / `_probe-i18n.mjs` / `_patch-i18n*.mjs` | 核对新页面 54 条 `tt()` 词条在 en/ja 全覆盖,并记录补词条的脚本 |
| `ego/` | 界面取证:ego 浏览器脚本 + 截图 + 浏览器出纸 PDF(见下) |

## ego 取证怎么复跑

```powershell
# 需 8090(打包版)或 5173(vite)在跑;脚本里写死了地址
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_wo-bom-sheet-20261211/ego/round-07-prod.mjs')"
```

| 脚本 | 验的是 |
|---|---|
| `round-01.mjs` | 电脑端首次打开:菜单入口 / 查工单 / 选行 / 组装·混料预览 |
| `round-03/04/06` | 顶部「登录工厂」切换器探查 + 切到正式账套(切账套要输密码重登) |
| `round-07-prod.mjs` | **正式库**桌面页全流程(3 行候选 → #1 → 组装 → 混料,含应配量 568.56 / 0.0247) |
| `round-09-printpath.mjs` | 拦 `window.print` 真跑打印链路(local 目标)+ 用 CDP `Page.printToPDF` 数页数 |
| `round-10/11` | 修身份行对齐(colgroup + flex)后的几何复测 |
| `round-12/14` | 手机端:带行号码直达、多行候选、无站点提示、作废行码提示 |
| `round-16/17` | 中文/英文/日文三语言走查(桌面 + 手机 + 纸面标题与列头) |

截图对应关系见 `docs/development/工单物料表扫码与打印-20261211.md` §五。

## 结论(一句话)

接口 12 条用例、界面 13 条场景、三语言、两账套、代理端 PDF 分页全部通过;
测试库与正式库**各读本账套**(同一工单号一边 1 行、一边 3 行,界面显示各自的数据)。
