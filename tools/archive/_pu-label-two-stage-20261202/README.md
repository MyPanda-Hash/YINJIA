# 打印材料码「两段式打码」— 取证与一次性脚本（2026-12-02）

> 用户口径：图一「生产日期自动当天填充，打印材料码不提供填写批次号」/ 图二「上下调换，打印批次号现在是手动填」
> ＋追问答复「二维码不带批次号，批次号由生单来决定就行……供应商打印一次，采购订单生单后再打印一次。
> 我希望在打印上可以看到这个流程」。
> 结论与改动清单见 `docs/development/打印材料码-两段式打码-20261202.md`。

## 目录

| 文件 | 用途 |
|---|---|
| `_i18n-patch.mjs` | 给 10 个语言包插 6 条新词条 + 改写「带入后锁定提示」那条（幂等，可重跑） |
| `_verify-api-test-ledger.mjs` | **测试账套**（`factory:'YJ_TEST'`）跑一遍后端：`dialog` 预填生产日期=当天 → `print` 传空批次 → `records` 回读 → `reprint` → `void` 清场 |
| `_stage-agents-row.mjs` | 只把 AGENTS.md 的索引行放进暂存区（当时工作区有别的会话未提交的改动，避免把别人的 hunk 塞进本提交） |
| `_q-test-orders.java` | 在测试账套里挑采购订单行的只读探针（本机 JDK 25 单文件运行；中文 SQL 需 `-Dfile.encoding=UTF-8`，实测仍踩坑，最后改用接口取单号） |
| `ego/round-01..15.mjs` | ego 浏览器逐轮脚本：登录态 → 采购订单列表 → `打印 ▾`（**点 `.tb-caret` 才出 `.tb-menu`**）→「打印材料码」→ 读弹窗 DOM 事实 |

## 复跑

```powershell
# ① 后端（只写测试账套，末尾自动作废清场）
node tools/archive/_pu-label-two-stage-20261202/_verify-api-test-ledger.mjs YJ-20261013-01

# ② 界面（ego 浏览器，5173 = 源码即时生效）
ego-browser nodejs -e "await import('file:///C:/Users/Lenovo/ego/pu-label-two-stage-20261202/round-14.mjs')"
```

## 这一轮的关键读数（round-14 输出）

```
hasBatchInput  : false          ← 批次号输入框确实没了
prodInputValue : 2026-12-02     ← 生产日期 = 当天
stageLines     : ① 本次打印（供应商）… ② 生单后回到这里…
```

## 坑

- **截图抓不到**：该面板 2445 张单据 + 页面 `?_r=` 自刷新，`Page.captureScreenshot` 连续 15s 超时
  （`page.screenshot` 与裸 CDP 都试过）⇒ 证据以 DOM 读值为准，不拿截图当唯一证据。
- **`打印` 是主操作 + caret 分离结构**：点 `.tb-main` 会直接打「打印采购订单」，必须 `.tb-caret`。
- **正式账套不许造数**：界面只做到"打开弹窗读值"，写入一律在测试账套走 API 并作废清场。
