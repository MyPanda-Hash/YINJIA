# 检验报告(QC_INSP_REC)长文本换行 / 打印断句 —— 取证与复跑

2026-12-03。报障:见 `docs/development/检验报告-长文本换行与打印-20261203.md`。

## 结论

| 检查项 | 改前 | 改后 |
|---|---|---|
| 检验方法控件 | 单行 `INPUT`(值不换行) | `TEXTAREA`(autosize 1~20 行) |
| 检验方法可见性 | `clientWidth 216 / scrollWidth 617`(约 2/3 看不见) | 5 行全部 `scrollHeight == clientHeight` |
| 检验方法打印 | 断在「…筛网分20」 | 整段印出 |
| 检测标准打印 | 超 6 行只印可见部分 | 六条标准全部印出 |
| 纸上的占位符 | 「请选择 / 选择日期 / 点击选择」13 处 | 0 处 |
| 页数(A4 横向) | 1(靠截断压进去) | 1(换行后仍在页内) |

## 脚本

按 `round-01 … round-06` 顺序跑(每轮一个新文件,不覆盖)。全部是**只读 + 测试账套造一张草稿**,
不碰正式账套;造出的草稿在 `round-05` / `round-06` 里当场删除,面板张数已回到原值 17。

| 脚本 | 做什么 |
|---|---|
| `round-01.mjs` | 打开 `#/panelx/list/QC_INSP_REC`,量纸面/列宽/单元格(先确认页面对得上) |
| `round-02.mjs` | 遍历单据,确认当时拿到的是只读(审批中)单,编辑态需要新增草稿 |
| `round-03.mjs` | **改前复现**:新增草稿 → 填长文本 → 量编辑态/打印态,截 `round-03-print.png`;打印图里「检验方法」断在「每档筛…」 |
| `round-04.mjs` | **改后复测**:同样造数填文本;`Page.printToPDF` 落 PDF(`round-04-print.pdf` / 页面图 `round-04-pdf-page1.png`) |
| `round-05.mjs` | 清理 `round-03/04` 遗留的空草稿(`JYSJ-2026-12-0001/0002`,已删除,17/17 恢复) |
| `round-06.mjs` | **最终验收**:5 行长文本 → 屏幕截图 `round-06-screen.png`、打印 `round-06-print.pdf` / `round-06-pdf-page1.png`;本轮造数当场删除 |
| `round-07.mjs` | **按报障截图那张单的真实 8 行文字**(含 6 行安全浸泡标准)再跑:编辑态 8 行全可见、表高 561px,纸面 `round-07-print.pdf` 仍 1 页;本轮造数当场删除(面板回到 17 张) |
| `round-15.mjs` / `round-17.mjs` / `round-18.mjs` | **本地留一张同内容单据**给用户查看:测试账套建 8 行草稿(**`JYSJ-2026-12-0005`**,物料 `YJ-XH-001` / 批次 `20261203`)→ 保存 → 重新打开核对 8 行全部 `TEXTAREA` 且 `scrollHeight == clientHeight`;截图 `demo-record-screen.png`、打印件 `demo-record-print.pdf` / `demo-record-pdf-page1.png`。**这张单不删**,等用户看过后再手动删(侧栏「删除」) |

`round-17` 同时抓了保存请求:`POST /api/px/callButton` 返回 `{"单据状态":"草稿","编号":"JYSJ-2026-12-0005"}`,
证明单据确实落库(不是只改了 DOM)。

运行方式(项目约定,见 `.dsh/skills/ego-browser-default/SKILL.md`):

```powershell
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_qc-rec-print-wrap-20261203/round-06.mjs')"
```

PDF 转图:`python _pdf6.py`(需要 PyMuPDF)。

## 数字怎么看

- **编辑态**:`scrollHeight == clientHeight` 才是「格子里能看全」;不等就是还有滚动(内容超出 20 行)。
- **打印态**:不要用屏幕 media 量 —— 打印规则都在 `@media print` 里。以 `Page.printToPDF` 出来的
  PDF/页面图为准(看断句、占位符、页数)。
- 纸面方向:QC_INSP_REC 没有注入 `@page`,沿用全局 A4 横向(841.9×594.96pt)。

## 注意

- `round-03/04` 里为了造长文本,会点「新增」建一张空草稿;**离开页面时前端的自动撤回不触发**
  (直接 `page.goto('about:blank')` 绕过了路由守卫),所以库里会留空单 —— 用 `round-05` 删,
  或复跑时自己改脚本在本轮内删掉(`round-06` 就是这么做的)。
- 造数只允许在测试账套(`YJ_TEST`)。页面顶部应显示「YINJIA-MES·测试库」。
