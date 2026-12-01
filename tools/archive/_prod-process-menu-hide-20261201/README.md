# 生产过程菜单隐藏 7 项(2026-12-01)

## 用户口径

> 「把我红框内的框选的模块内容都隐藏不显示,当前系统中这些无作用」

截图红框 7 项(全部摘除菜单入口):

| 菜单名 | 面板码 | 菜单 code |
|---|---|---|
| 生产异常处理单 | `PROD_ABN` | `prodAbn` |
| 生产日报表 | `DAY_REPORT` | `dayReport` |
| 投料确认单 | `FEED_CONFIRM` | `feedConfirm` |
| 物料混合记录 | `MIX_RECORD` | `mixRecord` |
| 造粒记录 | `GRAN_RECORD` | `granRecord` |
| 无黑处理登记 | `WH_RECORD` | `whRecord` |
| 封箱确认 | `PACK_CONFIRM` | `packConfirm` |

框外保留 4 项:`WO_REPORT` 工序报工单 / `WO_REPORT_LIST` 报工记录 / `WO_COMPLETION_LIST` 完工明细 /
`WO_MIXING_LIST` 混料记录(用户没框它)。

## 改法(轻路线,同 生产工单 / 样品管理 / 成型检验单 那批先例)

**只摘菜单入口,不动元数据与数据**:

- `frontend/src/business/menus.js` —— 7 行菜单项改为 `// 【2026-12-01 隐藏】…` 注释(可一次性恢复);
  一级目录「生产过程」与其余 4 项原样保留。
- `yj_panel` / `yj_field` / `yj_role_panel` 元数据、物理表、路由 `/panelx/list/<CODE>` **一个字节没动**
  ⇒ 老收藏 / 外部链接 / 已授权角色仍可直达面板,数据一条不丢;要彻底删表另立迁移脚本(本次不做)。
- `frontend/src/business/menus.test.js` —— 「生产过程组」用例改为钉 4 项,并新增「全树不得再出现这 7 个
  面板码 / 标题」的断言(防漏删或从别处溜回)。

## 验证(可复跑)

`round-01.mjs` = ego-browser 脚本(本机 `ego-browser nodejs -e "await import('file:///…/round-01.mjs')"`)。

- 地址:`http://localhost:5173/`(vite 源码版)
- 做法:悬停左栏一级目录「生产过程」→ 读 `.fly-card` 里的 `.card-item` 文案 + 截图
- 结果(2026-12-01 15:3x):浮层只剩 **4 项** —— `工序报工单 / 报工记录 / 完工明细 / 混料记录`,
  红框 7 项全部消失。证据图 `round-01.png`。

单元测试:

```powershell
cd frontend
node --test src/business/menus.test.js src/business/menuOverrides.test.js src/business/menuCard.test.js
# 51 pass / 0 fail
```

> 全量 `node --test` 有 5 条 `recordSheetConfigs.livedb.test.js` 失败(「活库可连通」——本机环境未带
> SQL 口令),与本改动无关,改动前后一致。

## 生效范围

- `5173`(vite):改完刷新即生效 ✅ 已实测。
- `8090`(jar 内置 static)/ 生产服务器:**需重新打包/部署**才变 —— 本次未做(工作区还有另一任务的
  未提交前端改动,打包会把它们一起塞进 jar)。

## 回滚

放开 `menus.js` 那 7 行注释,并把 `menus.test.js` 该用例改回 11 项即可。
