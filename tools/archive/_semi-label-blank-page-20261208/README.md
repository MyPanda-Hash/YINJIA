# 标识卡打印「偶数页出现空页」—— 取证与修复(2026-12-08)

> 用户报障原话:**「客户反应标识卡打印,偶数页会出现空页的情况」**
>
> ⚠ **第二轮更正(重要)**:用户后来明确「**是采购订单打印标识卡才出现的问题,不是半成品的标识卡**」,
> 并补充关键线索「**是预览的时候就看到了偶数页空白**」。
> ⇒ 真正中招的是**采购订单「打印标识卡」**(`print-formats.printProductCards`,75×100mm),
> 与半成品标识卡是**两套完全不同的代码**。见 §0;半成品那两处的修复保留(同样是真实隐患)。

---

## 零、真正的根因:采购订单标识卡 = 亚像素分页边界(已修)

**采购订单标识卡只走浏览器打印**,全程不经过打印代理、与打印机驱动无关 —— 这也解释了为什么
「预览里就能看到空白页」。

### 根因(有测量证据)

`.card{height:100mm}` 与纸高 100mm **只差 0.003px**:

| | 页高 | 卡高 | 卡底到页边余量 |
|---|---|---|---|
| 修复前 | 377.953px | **377.95px** | **0.003px**(死贴页边界) |
| 修复后 | 377.953px | 376.438px | **1.515px**(安全) |

卡底刚好压在下一条页边界上,浏览器真实分页时按设备像素取整(或纸的实际尺寸与名义值略有差异),
这点余量就**翻转**成"跨页":多出来的那一页只有几像素高 ⇒ **看起来就是一整页空白**,
而且**必然隔一页出现一次** ⇒ 与「偶数页空页」完全吻合。

> 为什么前几轮没复现:用理想纸高 `Page.printToPDF` 测,引擎对贴边情况不翻转;
> 换到**打印媒体(`Emulation.setEmulatedMedia({media:'print'})`)**下量卡底到页边的余量,问题立刻现形。

### 修法(不动版式、不改卡面尺寸)

- 卡高 `100mm` → **`99.6mm`**(+`max-height:99.6mm`),人为留 0.4mm ≈ 1.5px 安全余量;
- 分页只加在**非末张**(`.card:not(:last-child)`),最后一张不分页;
- 加 `break-inside:avoid` / `page-break-inside:avoid`,一张卡不许被劈开;
- 纸型仍是 `@page{size:75mm 100mm}`,**卡面内容/内边距/字号/二维码尺寸一个都没改**,只是卡框矮了 0.4mm。

### 证据(可复跑)

`round-10-printmedia.mjs`(打印媒体下测量):
```
写法    卡数  卡高px     卡底到页边最小余量   判定
修复前   2/3/6  377.95     0.003px            ⚠ 贴边(会翻页出空白页)
修复后   2/3/6  376.438    1.515px            安全
```
`round-08-subpixel.mjs`(亚像素几何)同样显示修复前每张卡 `spans=[n-1, n]` 全部"跨页"。
回归闸:`frontend/src/business/print-formats.test.js` 新增
「采购标识卡:卡高留安全余量,分页只加在非末张」。

---

## 一、结论:半成品标识卡的两条通道(第一轮,保留)

标识卡(半成品标识卡)有**两条出纸通道**,两条都有"一张标签被排成两页"的写法,已同时修掉:

| 通道 | 位置 | 根因 |
|---|---|---|
| ① 打印电脑(车间标签机,主路径) | `deploy/print-agent/print-agent.ps1` + `tools/printing/print-agent.ps1` 的 `Send-SemiLabelsToPrinter` | 绘制尺寸写死名义 100×120mm,而引擎**按驱动纸型分页**;驱动纸型与名义尺寸对不上(被驱动丢掉 / 名字对不上 / 差几毫米)⇒ 一张标签画完还剩一点纸,引擎多出一页白纸 ⇒ **n 张 = 2n 页,空页全在偶数位** |
| ② 浏览器兜底 | `frontend/src/business/semiLabel.js` 的 `semiLabelHtml` | 每张标签**无条件** `page-break-after:always`(靠 `:last-child` 去抵消),且盒高写死 `120mm` 再叠边框/内边距 ⇒ 末尾多一张白纸 / 一张标签被劈成两页 |

> ⚠ 半成品标识卡的**盒高不能直接照搬"减 0.4mm"** —— 它 `height:120mm` 时已带 `max-height` 且
> 实测页数=卡数;若后续也出现同类空页,用 `round-10` 的打印媒体测量法先确认卡底余量再改。

## 二、现场判据(怎么确认客户走的是哪条)

看打印电脑上 `print-agent` 的 `agent.log`:

- 有 `[标识卡] 用驱动纸型「…」` / `[标识卡] 驱动里没有 100×120mm 的纸型,按自建纸型打印` ⇒ 走通道 ①;
- 手机/电脑上直接弹浏览器打印对话框 ⇒ 走通道 ②;
- **采购订单「打印标识卡」⇒ 永远走浏览器打印**(不经代理),见 §0。

## 三、改了什么

### 通道 ① 打印代理(两份脚本同一处,内容逐字一致)

1. **先按尺寸认驱动纸型**(容差 3mm),认不到才自建 —— 让引擎的分页高度 = 驱动纸高 = 我们画的框;
2. **绘制坐标改用本页实际尺寸**(`$e.PageSettings.PaperSize`)+ **可打印区原点**(`HardMarginX/Y`),
   热敏机的物理不可打印边不会再把右边框和右下角二维码裁掉;
3. **越界分支显式 `$e.HasMorePages = $false`** —— 原来只写 `return`,`HasMorePages` 会沿用上一轮的
   `$true`,引擎可能无限续页(现场表现为"打不完 / 末尾一堆空白页");
4. 版式比例全部改成**毫米占比**(`$H * (4/120)` 这类),换标签纸不用改数字。

### 通道 ② 浏览器打印

1. 分页**只加在"后面还有标签"的那张上**(`.lbl:not(:last-child)`),最后一张不分页 ⇒ 末尾不多纸;
2. 盒高**仍写死毫米** `height:120mm` + `max-height:120mm`,靠 `box-sizing:border-box` 把边框/内边距
   算进纸高里面;
   ⚠ 一开始试过 `height:100%`,实测标签被压成 **189px**(纸高 453px)、宽度撑到 1510px,整个版面塌掉 ——
   已回退,**不许再用 `height:100%`**(单测钉住了这条);
3. 加 `break-inside:avoid` / `page-break-inside:avoid`,一张标签不许被劈成两页;
4. 每张标签带 `is-last` 类(探针/单测的稳定钩子)。

## 四、验证证据(可复跑)

### 4.1 浏览器通道:真实模块 → printToPDF → 数页数

`round-03.mjs`(**直接 import 仓库里改动后的 `semiLabel.js`**,不手抄 CSS):

```
目标: 标签 378×453.5 px (100×120mm)
标签数  PDF页数  单张高px   全部撑满?  判定
1       1        453.5      是          PASS
2       2        453.5      是          PASS
3       3        453.5      是          PASS
5       5        453.5      是          PASS
8       8        453.5      是          PASS
全部通过:页数 = 标签数,没有空页,每张标签撑满一页
```

`round-02.mjs` 是对比实验(为什么选 `height:120mm` 而不是 `height:100%`):

```
mode  n  labels  pages  标签高px  标签宽px  判定
OLD   3  3       3      453.5     378       OK
A     3  3       3      453.5     378       OK      <-- 采用的写法
B     3  3       3      189.3     1510.4   标签被压扁 <-- height:100%,已否决
C     3  3       3      453.5     378       OK
```

复跑:
```powershell
cd C:\Users\Lenovo\ego
ego-browser nodejs -e "await import('file:///C:/Users/Lenovo/ego/semi-label-blank-page-20261208/round-03.mjs')"
```

### 4.2 打印代理:PDF 模式数页数

`verify.ps1` 抽出 `Send-SemiLabelsToPrinter`,以 PDF 模式打 3 张标签再数 `/Type /Page`:

```
labels = 3
[标识卡] 驱动里没有 100×120mm 的纸型,按自建纸型打印(...)
/Type /Page: 3
/Count     : 3
[PASS] pages 3 == labels 3 (no blank page)
```

复跑:`powershell -NoProfile -ExecutionPolicy Bypass -File verify.ps1 -Count 3`

### 4.3 单测

`frontend/src/business/semiLabel.test.js` 增加了 5 条回归闸(分页只加在非末张、不许 `height:100%`、
`max-height` 兜底、`break-inside:avoid`、`border-box`)。全量 `src/business/**/*.test.js`:**587 passed / 0 failed**。

## 五、⚠ 本机复现不了的部分(如实记录)

本机只有 `Microsoft Print to PDF` / `XPS`(**没有任何标签纸型**,纸型表里只有 A4/A5/Letter 等),
两种写法在本机都是 3 张 3 页 —— **空页在现场那台标签机上才出得来**:

- 本机 `HardMargin = 0,0`,驱动接受自建 100×120mm 纸型 ⇒ 引擎分页高度正好等于绘制高度;
- 现场热敏标签机常见:驱动**忽略**自定义纸型(退回 A4 高 1169,而内容只有 472)、
  或纸型名是「100 x 120 mm」与代码拼的 `100x120mm` 对不上、或实际纸与名义差 1~2mm。

**所以现场仍需复测一次**,并在 `agent.log` 里确认走的是哪条分支:

| 日志 | 含义 | 处置 |
|---|---|---|
| `[标识卡] 用驱动纸型「…」` | 已认到标签纸 | 正常,应 1 张 1 页 |
| `[标识卡] 驱动里没有 100×120mm 的纸型,按自建纸型打印` | 驱动里没建这张纸 | **请在驱动里新建 100×120mm 标签纸**,否则仍可能每张后多一页白纸 |

## 六、部署注意

- 打印代理是**现场电脑上的独立脚本**,换 jar 不会更新它 ⇒ 必须把
  `deploy/print-agent/print-agent.ps1` 拷到打印电脑、重启代理(或 `-Install` 重设自启)。
- 浏览器通道随前端发布生效(`npm run build` → 同步 `backend/src/main/resources/static`)。

## 七、文件清单

| 文件 | 改动 |
|---|---|
| `deploy/print-agent/print-agent.ps1` | `Send-SemiLabelsToPrinter` 纸型认领 + 按本页实际尺寸绘制 + 续页显式置假 |
| `tools/printing/print-agent.ps1` | 同上(两份内容逐字一致) |
| `frontend/src/business/semiLabel.js` | 分页只在非末张 + 盒高毫米写死 + `max-height` + `break-inside:avoid` |
| `frontend/src/business/semiLabel.test.js` | +5 条回归闸 |
