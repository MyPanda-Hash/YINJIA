import sys
sys.stdout.reconfigure(encoding="utf-8")
p = r"D:\YINJIA-main\deploy\部署台账.md"
t = open(p, encoding="utf-8").read()
if "| 79 |" in t and "## 部署 #79" in t:
    print("[skip] 已有 #79"); raise SystemExit
row = ("| 79 | 2026-11-30 14:59 | `deploy_src.py --ref b80bd6757`<br>(WinRM · basic · 1 提交:"
       "**首页页签不变量** —— 桌面页签不许被面板标题改名、丢了自动补回;修用户报障"
       "「明明已经到桌面了,上面还是显示是退料单」) | 增量(**只换 jar** + 库备份 273.1 MB;本批 0 条迁移) | 0 | "
       "jar `B51E3BEB…` / `index-iTD8NX5J.js` / built `2026-11-30 14:35:25` | "
       "jar `825C138E…` / `index-VkUTfdKN.js` / built `2026-11-30 14:59:19` | 910 → **910** | — | "
       "**ALL-OK**(线上复现损坏态 → 修复后页签栏正确) | "
       "`app-20261130-145929.jar` + `pre-deploy-20261130-145921.bak`(273.1 MB) |")
section = """
---

## 部署 #79(2026-11-30 14:59)—— 首页页签不变量(桌面页签不被面板名改写/丢了自动补回)

**用户报障**:「为什么会出现这种情况,明明已经到桌面了,上面还是显示是退料单」——
桌面内容在,页签栏只剩一条 `暂收退料单`(面板名、还可关闭)。

**根因**(页签栏只渲染 `stores/tabs.tabs`,标题与 affix 谁最后 `open()` 过就听谁的):
1. `open()` 只按 path 认页签、不看它叫什么 ⇒ 任何一次 `open({ path: '/dashboard', title: '<面板名>' })`
   都能把首页那条页签**改名**;
2. 首页页签一旦不在列表里(被当普通页签关掉/被清空),桌面就变成一条"名字来自菜单/面板"的普通页签;
   而路由 watcher 只 `setActive('/dashboard')`,**不会把首页页签补回来** ⇒ 内容在桌面、页签写着上一张单。

**改法**:`stores/tabs` 引入 `ensureHome()` 不变量 —— 缺了就 `unshift` 补回第一位,标题/affix 一律以
`homeTab()` 为准(桌面=我的桌面、手机=手机扫码);`open / setActive / close / closeOthers / closeAll`
五个入口全跑一遍;`open()` 命中首页路径时直接接管,调用方传的标题忽略。

**验收**:
- 单测:`tabs.test.js` 新增 3 条(首页不许被改名 / 丢了 setActive 自动补回并排第一 / close+closeOthers+closeAll 之后都在);
  连同既有 `sessionSwitchTabs` 共 8/8 通过。全量 `node --test` 2645/2649(4 条既有红灯与本批无关)。
- 线上(ego,`http://36.140.66.163:8090`):把 pinia 页签 store 改成报障现场(只剩一条 `暂收退料单`、active 指着它)
  ⇒ 页签栏确实只剩这一条(**复现**);再切走面板并回桌面 ⇒ 页签栏变成
  「我的桌面(active、不可关闭)+ 暂收退料单 + 来料检验单」(**修复**)。
  截图:`tools/archive/_tabs-home-20261130/round-38-after-fix.png`;脚本 round-36..38 / round-40(生产复验)。

### 三条指纹

| 项 | 部署前 | 部署后 |
|---|---|---|
| jar SHA256 | `B51E3BEB0D02EB892B459DB1203FD6D0537A65648D8951ACAF17267B0896E169` | **`825C138E83C90B44FCBE7BFFEB12F1863EFEC940ED8BF740D2AD5D902A537F12`**(94.3 MB) |
| 前端入口 | `assets/index-iTD8NX5J.js` | **`assets/index-VkUTfdKN.js`** |
| 构建时间 | 2026-11-30 14:35:25 | **2026-11-30 14:59:19** |
| `yj_schema_log` | 910 | **910**(本批无迁移) |

### 回滚点

- jar:`C:\\yinjia\\backup\\app-20261130-145929.jar`
- 正式库:`C:\\yinjia\\backup\\pre-deploy-20261130-145921.bak`(273.1 MB;本批 0 迁移,回滚只需换 jar)
- 注:本批部署**不动库**;测试库是同日 14:52 从正式库整库还原的那份(见上一节)。
"""
lines = t.splitlines()
idx = next((i for i, ln in enumerate(lines) if ln.startswith("| 78 | ")), None)
assert idx is not None, "找不到 | 78 | 行"
lines.insert(idx + 1, row)
out = "\n".join(lines).rstrip("\n") + "\n" + section
open(p, "w", encoding="utf-8", newline="\n").write(out)
print("[ok] 已写入 #79 表格行 + 详细小节")
