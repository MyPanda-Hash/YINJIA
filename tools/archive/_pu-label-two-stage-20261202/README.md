# 打印材料码「两段式打码」— 取证与一次性脚本（2026-12-02）

> 用户口径：图一「生产日期自动当天填充，打印材料码不提供填写批次号」/ 图二「上下调换，打印批次号现在是手动填」
> ＋追问答复「二维码不带批次号，批次号由生单来决定就行……供应商打印一次，采购订单生单后再打印一次。
> 我希望在打印上可以看到这个流程」＋第二轮「生单里面就不要打印的占位了批次号了。可以自由生单」。
> 结论与改动清单见 `docs/development/打印材料码-两段式打码-20261202.md`。

## 目录

| 文件 | 用途 |
|---|---|
| `_i18n-patch.mjs` | 第一轮：给 10 个语言包插 6 条新词条 + 改写「带入后锁定提示」（幂等，可重跑） |
| `_i18n-patch-free-batch.mjs` | 第二轮：插「勾选即按上面填的批次号生单（打印记录不再决定批次号）」× 10 语言 |
| `_verify-api-test-ledger.mjs` | **测试账套**（`factory:'YJ_TEST'`）跑一遍后端：`dialog` 预填生产日期=当天 → `print` 传空批次 → `records` 回读 → `reprint` → `void` 清场 |
| `_stage-agents-row.mjs` | 只把 AGENTS.md 的索引行放进暂存区（当时工作区有别的会话未提交的改动，避免把别人的 hunk 塞进本提交） |
| `_q-test-orders.java` | 在测试账套里挑采购订单行的只读探针（JDK 25 单文件运行；中文 SQL 踩了源码编码坑，最后改用接口取单号） |
| `_q-*.sql` | 用 `sqlcmd -f 65001` 查「有已打印待生单的采购订单 / 其审核状态 / 打印行 id」的只读 SQL |
| `ego/print-two-stage/round-01..16.mjs` | 第一轮：登录态 → 采购订单列表 → `打印 ▾`（**点 `.tb-caret` 才出 `.tb-menu`**）→「打印材料码」→ 读弹窗 DOM 事实 |
| `ego/free-generate/round-01..11.mjs` | 第二轮：想进「分批送料」看批次号是否还被锁（**没跑通**：该面板「生单」主按钮在表单态一直 disabled，明细表没有行勾选框） |

## 复跑

```powershell
# ① 后端（只写测试账套，末尾自动作废清场）
node tools/archive/_pu-label-two-stage-20261202/_verify-api-test-ledger.mjs YJ-20261013-01

# ② 界面（ego 浏览器，5173 = 源码即时生效）
ego-browser nodejs -e "await import('file:///C:/Users/Lenovo/ego/pu-label-two-stage-20261202/round-14.mjs')"
```

> 注意：两轮 ego 脚本的文件名撞了（都叫 round-NN），所以按轮次分了两个子目录；
> 跑之前把要跑的那个子目录里的文件拷回 `C:/Users/Lenovo/ego/pu-label-two-stage-20261202/` 下即可。

## 第一轮的关键读数（`ego/print-two-stage/round-14.mjs` 输出）

```
hasBatchInput  : false          ← 批次号输入框确实没了
prodInputValue : 2026-12-02     ← 生产日期 = 当天
stageLines     : ① 本次打印（供应商）… ② 生单后回到这里…
```

## 坑

- **截图抓不到**：该面板 2445 张单据 + 页面 `?_r=` 自刷新，`Page.captureScreenshot` 连续 15s 超时
  （`page.screenshot` 与裸 CDP 都试过）⇒ 证据以 DOM 读值为准，不拿截图当唯一证据。
- **`打印` 是主操作 + caret 分离结构**：点 `.tb-main` 会直接打「打印采购订单」，必须 `.tb-caret`。
- **`生单` 同理**：`分批送料` 是 `.tb-main` 的动作，但它在**表单态**是 disabled ——
  明细行要在**列表态**勾选才解锁；`?focus=<单号>` 也不一定跳得过去（实测无效），
  可靠做法是 `查询` 弹窗里按「单据编号」精确查（见 `ego/free-generate/round-06.mjs`）。
- **正式账套不许造数**：界面只做到"打开弹窗读值"，写入一律在测试账套走 API 并作废清场。
- **同一轮里两个 ego 空间的脚本重名**会互相覆盖存档 ⇒ 存证按空间分子目录。
