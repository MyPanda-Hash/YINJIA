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

`round-02.mjs` = 同一套断言跑 **8090 打包版**(证据 `round-02.png`),另打印页面实际加载的
`script[src]`(换包证据:`./assets/index-BnFXGhL0.js`)。

`round-03.mjs` = 换包后功能页烟测(防 chunk 404 / 白屏):`WO_REPORT_LIST` 50 行、`WO_MIXING_LIST` 8 行、
`WO_COMPLETION_LIST` 100 行,`performance` 里 0 条 4xx/5xx 资源。

`round-04.mjs` = **「只摘菜单入口」的自证**:隐藏后的老地址
`#/panelx/list/DAY_REPORT`、`#/panelx/list/PROD_ABN` 仍能打开并出数据(各 5 行)——
面板/权限/数据都在,只是侧栏不再挂入口;要给用户「彻底删掉」另说,见下「进一步」。

单元测试:

```powershell
cd frontend
node --test src/business/menus.test.js src/business/menuOverrides.test.js src/business/menuCard.test.js
# 51 pass / 0 fail
```

> 全量 `node --test` 有 5 条 `recordSheetConfigs.livedb.test.js` 失败(「活库可连通」——本机环境未带
> SQL 口令),与本改动无关,改动前后一致。

## 生效范围

- `5173`(vite):改完刷新即生效 ✅ 已实测(`round-01`)。
- `8090`(jar 内置 static):**已重建并实测通过**(`round-02`,2026-12-01 15:41);
  生产服务器 `36.140.66.163` **未部署**(要上线另走 `deploy/winrm/deploy_src.py --app-only` + 部署台账)。

### 8090 重建过程(可复跑)

工作区当时有另一任务的未提交前端改动(`DocSheet.vue` / `docSheetConfigs.js` 等),直接
`npm run build` 会把它们一起塞进 jar ⇒ 用**干净 worktree 只按本次提交构建**:

```powershell
git worktree add --detach D:\workspace\_yinjia-wt-menu-hide 2be74b81d   # 本次代码提交
New-Item -ItemType Junction -Path D:\workspace\_yinjia-wt-menu-hide\frontend\node_modules `
  -Target D:\workspace\yinjia\frontend\node_modules                     # 复用依赖,免重装
cd D:\workspace\_yinjia-wt-menu-hide\frontend; npm run build
```

> ⚠ 踩坑:G11(esbuild 临时目录删除被拒)在**新建 worktree** 里会再犯 ——
> `vite.config.js` 把 TEMP 指向该 worktree 的 `.esbuild-tmp`,Go 侧删除同样 `Access is denied`。
> 治法:临时把那份 `vite.config.js` 的 `ESBUILD_TMP` 指到**主仓库**的 `.esbuild-tmp`
> (`D:/workspace/yinjia/.esbuild-tmp/`),与主仓库构建同一路径,构建即过(仅改 worktree,不入库)。

产物落地:

1. `backend/src/main/resources/static` 全量换成新 dist(index 入口 `index-C8AvLbK-` → `index-BnFXGhL0`),
   随任务单独提交(`chore: 前端静态产物同步(生产过程隐藏 7 项记录类面板)`);
   其余 chunk 名是引用级联变化(逐字节只差 import 的 index 名,内容等价),顺带清掉历史残留 `index-BGbQGMFM.js`。
2. **先停 8090 再 `jar uf`**(运行中的 java 占着 jar,不停会报 `Files.move … Access is denied`):
   ```powershell
   powershell -ExecutionPolicy Bypass -File tools\scripts\start-prod.ps1 -Stop
   cd backend
   jar uf target\yinjia-mes-backend-0.1.0.jar -C <stage> BOOT-INF/classes/static   # stage 里是 dist 的 BOOT-INF 结构
   Copy-Item -Force target\yinjia-mes-backend-0.1.0.jar target\app.jar
   ```
3. 启动**不复用 `start-prod.ps1`**(它会先跑 `tools\sync-db.bat`,而当时 `db-migrations.txt` 里还有另一任务的
   未提交迁移),按同一命令行手工起:
   ```powershell
   Start-Process -FilePath "$env:USERPROFILE\.jdks\ms-25.0.4\bin\java.exe" `
     -ArgumentList "-jar","target\yinjia-mes-backend-0.1.0.jar" `
     -WorkingDirectory "D:\workspace\yinjia\backend" -WindowStyle Hidden
   ```
4. 验收:`GET http://127.0.0.1:8090/index.html` → `./assets/index-BnFXGhL0.js`;
   页面 `script[src]` = `./assets/index-BnFXGhL0.js`;左栏浮层 4 项(`round-02.png`)。
   jar 大小 98,914,288 → 99,998,288(新增 chunk 入包,旧 chunk 仍留在包内、无引用,不影响运行)。

## 回滚

放开 `menus.js` 那 7 行注释,并把 `menus.test.js` 该用例改回 11 项即可。

## 进一步(本次未做,按需另立任务)

用户若确认这 7 张单**永远不会再用**,可走「重路线」:另立迁移脚本删 `yj_panel` / `yj_field` /
`yj_role_panel` 行(必要时删物理表、清译名),并同批删掉这 7 段注释 —— 那是不可逆操作,
需要先按 `docs/development/数据库表清单.md` + `tools/db-inuse-tables.txt` 逐表核证据。
