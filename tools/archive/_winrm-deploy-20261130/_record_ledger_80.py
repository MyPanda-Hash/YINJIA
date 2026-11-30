import sys
sys.stdout.reconfigure(encoding="utf-8")
p = r"D:\YINJIA-main\deploy\部署台账.md"
t = open(p, encoding="utf-8").read()
if "| 80 |" in t and "## 部署 #80" in t:
    print("[skip] 已有 #80"); raise SystemExit
row = ("| 80 | 2026-11-30 15:30 | `deploy_src.py --ref 3f6409a46`<br>(WinRM · basic · 1 提交:"
       "**迟到的 load 不再用全局面板码取配置** —— 根治「打开单据多了以后,页签名一直在入库/暂收单之间跳」) | "
       "增量(**只换 jar** + 库备份;本批 0 条迁移) | 0 | "
       "jar `658A7D02…` / `index-mMEOvrKb.js` / built `2026-11-30 15:17:21` | "
       "jar `E471232F…` / `index-BRB0EpEr.js` / built `2026-11-30 15:30:10` | 910 → **910** | — | "
       "**ALL-OK**(线上探针:title 写入 0 条 / 页签标题与 path 一一对应) | "
       "`app-20261130-153021.jar` + `pre-deploy-20261130-153012.bak` |")
section = """
---

## 部署 #80(2026-11-30 15:30)—— 页签名「入库↔暂收单」乱跳的根治

**用户报障**:「打开单据多了以后,会出现名字乱跳的情况,一直在入库和暂收单之间跳动」
(截图里两条页签同名「送料暂收单」,其中一条其实是采购入库单被改了名)。

**定位(生产实测,不是猜的)**:
1. 给 pinia 的 tabs store 装探针 ⇒ 改名是 **直接赋值**(`mutation.type = 'direct'`),不走 `open()`;
2. 再给每条页签的 `title` 装 setter 抓调用栈 ⇒ 落点是 `PanelxList.loadCrg()` 里的
   `curTab.title = panelName.value`;
3. 上一版(部署 #79)已给这句加 `isFrontPage()` 守卫,仍会改名 ⇒ 实例当时确实是前台,
   问题在 **`panelName` 是别的面板的名字**。

**真凶**:路由是 `<component :is="Component" :key="route.path">` —— 切面板会**销毁旧实例、建新实例**,
但旧实例里还在飞的 `load()`/`loadCrg()` 并不会因实例销毁而停;跑完时 `panelCode.value`(全局路由派生)
已经是新面板 ⇒ 旧实例按新面板的码取配置、拿到新面板的名字,再写回**自己那条页签**
⇒ 页签栏里「入库 ↔ 暂收单」互相改名。

**改法**:PanelxList 新增 `ownPanelCode`(从 ownPath 解析),`loadCrg()` 取配置改用它;
标题/页签同步仍只在 `isFrontPage()` 时做。迟到的请求只能拿自己的码、自己的名字。

**验收(线上 round-44 探针)**:
- 连开 4 张单后再来回切 3 轮:`title` 写入日志 **0 条**(修前同一操作有 4 条跨面板改名:
  采购入库单→送料暂收单、来料检验单→送料暂收单、QC_RECV←来料检验单 …);
- 最终页签与 path 一一对应:`送料暂收单@QC_RECV / 采购入库单@PURCHASE_IN /
  来料检验单@QC_INSP / 采购订单@PU_ORDER`;
- 守卫测试 `tabsIdentity.test.js` 4 条 + `tabs.test.js` 5 条全绿;全量 2649/2653(4 条既有红灯与本批无关)。

### 三条指纹

| 项 | 部署前 | 部署后 |
|---|---|---|
| jar SHA256 | `658A7D023C7694C6EDF3722E24E992B3CE3D29395046C86268F90A665138A1DB` | **`E471232F1F002D4FDA62F0A55C75EE35EBF53D493C5AC66EF76FF4D7F00092C9`**(94.3 MB) |
| 前端入口 | `assets/index-mMEOvrKb.js` | **`assets/index-BRb0EpEr.js`** |
| 构建时间 | 2026-11-30 15:17:21 | **2026-11-30 15:30:10** |
| `yj_schema_log` | 910 | **910**(本批无迁移) |

### 回滚点

- jar:`C:\\yinjia\\backup\\app-20261130-153021.jar`
- 正式库:`C:\\yinjia\\backup\\pre-deploy-20261130-153012.bak`(本批 0 迁移,回滚只需换 jar)

### 附注(审 diff 别被吓到)

`frontend/src/core/views/PanelxList.vue` 本批由脚本改写,**行尾从 CRLF 变成 LF** ⇒ `git diff`
会显示 1.7 万行整文件重排(内容只动了 `ownPanelCode` / `loadCrg` / 页签相关 10 余处)。
看实质差异用 `git diff -w`。仓库里 `PanelxForm.vue`、`stores/tabs.js` 本来就是 LF,不冲突。
"""
lines = t.splitlines()
idx = next((i for i, ln in enumerate(lines) if ln.startswith("| 79 | ")), None)
assert idx is not None, "找不到 | 79 | 行"
lines.insert(idx + 1, row)
out = "\n".join(lines).rstrip("\n") + "\n" + section
open(p, "w", encoding="utf-8", newline="\n").write(out)
print("[ok] 已写入 #80 表格行 + 详细小节")
