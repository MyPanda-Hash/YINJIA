# _rail-sort-20261203 — 列表排序「未处理优先」取证(2026-12-03)

口径与实现见 [`docs/development/列表排序-未处理优先-20261203.md`](../../../docs/development/列表排序-未处理优先-20261203.md)。

## 环境

- 前端 `http://localhost:5173`(vite,源码即时生效;`/api` 代理到 8090)
- 后端 `http://127.0.0.1:8090`(`tools\scripts\rebuild-prod.ps1` 打的 jar,已含本次改动)
- ego 浏览器当前会话 = `YINJIA-MES·测试库`(`HSDZ_MES_TEST`,采购入库单 464 张)

## 复跑

```powershell
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_rail-sort-20261203/round-12.mjs')"
```

`round-01..07` 是过程轮(打开页面 / 定位左栏 / 后端重启后恢复会话),`round-08..11` 是修好转发层前后的对比与接口量测,
`round-12` 是最终三张截图那次。

## 结论(round-12 输出)

| 面板 | 下拉 | 首屏行(可见) |
|---|---|---|
| 采购入库单 · 时间倒序 | 有,默认「时间倒序」 | 前 6 行是未审核草稿,**第 7 行起是 `已转 / 已审核`**(CGRK-20261014-03407…) |
| 采购入库单 · 未处理优先 | 有,切过去即记住(`localStorage.mes_rail_sort_PURCHASE_IN=pending`) | 前 6 行不变,**第 7 行起全部是 `未转 / 草稿`**(PI-2026-10-0104…),已处理单被推到后面的页 |
| QC_BHC 不合格品处理单(制程) | **没有下拉**(`metadata.pendingSort` 未下发 = 表上没有 `是否已转ERP`) | 与改动前一致 |

接口量测(`round-09`,采购入库单 `pageSize=100`):

```
时间倒序   : 已处理 44 / 未处理 56,首条已处理在第 7 位  ⇒ 交错
未处理优先 : 已处理  0 / 未处理 100,firstProcessedAt=-1 ⇒ 整页都是未处理(grouped=true)
```

尾部样例 `TCGRK-0044|已审核|未转` 仍算**未处理** —— 与用户口径「不是已审核或未转erp这两个标志都算」一致。

## 踩坑留痕

第一版 `PxRuntimeService`(控制器注入的 `PanelRuntimeService` 实现)漏了 7 参重载的转发,
接口里那个是 **default 方法(忽略 sortMode)** ⇒ 前端传了 `pending` 也静默走老排序,
界面看起来"开关毫无反应"(`round-09` 改前:两种模式 pattern 完全相同)。补上显式转发后立刻生效。
**以后任何往 `PanelRuntimeService` 加方法,必须同时在 `PxRuntimeService` 加转发,否则永远走 default 实现。**
