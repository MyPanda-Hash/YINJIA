# 纸面加「物料编码」取证（2026-12-03）

> 用户口径：「所有打印的领料单和退料单都要在订单号后面都要带有物料编码」。
> 口径与改法见 `docs/development/领料退料单纸面加物料编码-20261203.md`。

## 一、验的是什么（两条出纸通道都要看）

| 通道 | 谁在用 | 这一轮怎么验 |
|---|---|---|
| 打印电脑代理（真出纸） | 现场主用：`PICK_SLIP` / `OTHER_PICK_SLIP` / `OTHER_RET_SLIP` / `MAT_RET_SLIP` | `print-agent.ps1 -Mode Pdf` 真跑一遍，落到 PDF，再抽文本层 + 截图 |
| 浏览器兜底打印层 | 那台电脑没装代理 / 代理掉线时 | ego 里 `import('/src/business/print-formats.js')` 渲染**真实** `pickSlipHtml` 再截图 |

## 二、复跑步骤

### ① 代理：落一张 PDF（不碰打印机）

```powershell
$dir = "$env:TEMP\agent-test-20261203"
New-Item -ItemType Directory $dir -Force | Out-Null
Copy-Item deploy\print-agent\print-agent.ps1,deploy\print-agent\compat-ps2.ps1 $dir -Force
# ⚠ 不要拷 print-agent.config.json（里面可能有 -Server，会去轮询现场服务器）
powershell -NoProfile -ExecutionPolicy Bypass -File "$dir\print-agent.ps1" -Mode Pdf -Port 18799 -PdfDir "$dir\out"
```

### ② 另开窗口：POST 一张 8 行领料单

```powershell
$rows = @(
  @{ 物料编码='YJ-XBL-001'; 材料名称='中效阻燃烧结炭棒/滤芯'; 规格='63*40*242.5'; 单位='支'; 请领数量=0; 实发数量=250; 备注='PC0000' },
  @{ 物料编码='YJ-BSB-130'; 材料名称='黑色无纺布130g';       规格='220*238mm(10寸)'; 单位='张'; 请领数量=0; 实发数量=250; 备注='PC0000' },
  @{ 物料编码='C-89-04**TB'; 材料名称='5寸透明网';            规格='255mm';          单位='PCS'; 请领数量=0; 实发数量=250; 备注='PC0000' },
  @{ 物料编码='YJ-M-0007';  材料名称='密封圈';              规格='灰色中性(细棉)'; 单位='PCS'; 请领数量=0; 实发数量=500; 备注='PC0000' },
  @{ 物料编码='YJ-BZ-0011'; 材料名称='包装盒';              规格='10寸(TPR)';     单位='PCS'; 请领数量=0; 实发数量=500; 备注='PC0000' },
  @{ 物料编码='YJ-LX-0021'; 材料名称='滤纸';                规格='37.5*37.5*29';  单位='个';  请领数量=0; 实发数量=10;  备注='PC0000' },
  @{ 物料编码='YJ-JD-0002'; 材料名称='胶垫';                规格='配37*37*28.5使用'; 单位='个'; 请领数量=0; 实发数量=80;  备注='PC0000' },
  @{ 物料编码='YJ-BX-0003'; 材料名称='包装箱';              规格='';              单位='张'; 请领数量=0; 实发数量=250; 备注='PC0000' }
)
$job = @{ 类型='PICK_SLIP'; 标题='生产领料单（组装）'; 工单号='GD-2026-11-0038'; 工单行号=1;
          领料单号='LL-2026-11-0022'; 领料部门='仓管部'; 打印日期='2026-12-03';
          二维码内容='0@GD-2026-11-0038@1001@A'; 明细=$rows; 来源='verify' }
$bytes = [System.Text.Encoding]::UTF8.GetBytes(($job | ConvertTo-Json -Depth 6 -Compress))
(Invoke-WebRequest -Uri 'http://127.0.0.1:18799/print' -Method Post -Body $bytes `
   -ContentType 'application/json; charset=utf-8' -UseBasicParsing).Content
```

### ③ 抽文本层（验"列头 + 每行编码真的画上去了"，不靠肉眼）

```powershell
java '-Dstdout.encoding=UTF-8' --class-path .m2-repo\com\github\librepdf\openpdf\1.3.32\openpdf-1.3.32.jar `
  tools\_PdfText.java "$env:TEMP\agent-test-20261203\out\GD-2026-11-0038_L1_*.pdf" "$env:TEMP\agent-test-20261203\out\slip.txt"
```

## 三、结论（本轮实测）

| # | 验什么 | 结果 |
|---|---|---|
| 1 | 代理 PDF 的列头 | 文本层第一行表格头 = `订单号 物料编码 材料名称 规格 单位 请领数量 实发数量 备注`（见 `pdf-文本层.txt`） |
| 2 | 8 行编码逐个在纸上 | `YJ-XBL-001 / YJ-BSB-130 / C-89-04**TB / YJ-M-0007 / YJ-BZ-0011 / YJ-LX-0021 / YJ-JD-0002 / YJ-BX-0003` 全部命中 |
| 3 | 版面没被挤坏 | `shot-02-agent-pdf.png`：八列都在纸内、编码不出省略号、`中效阻燃烧结炭棒/滤芯` 折两行仍完整、签名四条仍在 |
| 4 | 浏览器层 | `shot-01-browser-layer.png` + DOM 探针：`headCount=8`、首行 8 格、8 个编码全在 |
| 5 | 单测 | `cd frontend; node --test src/business/print-formats.test.js` → 46 pass（含新增「物料编码紧跟订单号」） |
| 6 | 代理脚本语法/BOM | `Parser::ParseFile` 两份 `.ps1` 均 OK；仍是 UTF-8 **带 BOM** |

## 四、第二轮：三张扫码单用**真实单据**各打一张（2026-12-03 用户追问「其他领料，生产退料，其他退料都得有」）

第一轮只用了合成数据，证明不了「这三张单的明细里到底有没有物料编码」——这三张单的明细是
`POST /api/px/slip/rows`（`OtherSlipController`）按单号取的。所以第二轮**全用真单**：

```powershell
# ① 从正在跑的后端(8090)取三张真单的纸面载荷 → payload-*.json
powershell -NoProfile -ExecutionPolicy Bypass -File tools\archive\_slip-material-code-20261203\fetch-payloads.ps1
# ② 用**真的** buildSlipPayload 拼载荷,POST 给代理落 PDF → 三张 PDF
node tools\archive\_slip-material-code-20261203\render-three.mjs
# ③ 抽文本层 + ego 截图(round-03.mjs)
```

| 单据 | 真单号 | 明细 | 纸上「订单号」 | 纸上「物料编码」 |
|---|---|---|---|---|
| 其他领料单 | `QTCK-20260908-01109` | 6 行 | 空（不挂工单，本就如此） | `B-46-13 / B-46-20 / B-46-22 / B-46-10 / B-80-08 / B-06-04`（6/6） |
| 生产退料单 | `TL-2026-11-0013` | 2 行 | `GD-2026-10-0217#10` | `YJ-KBL-003 / YJ-TBRW-001`（2/2） |
| 其他退料单 | `TL-2026-11-0008` | 1 行 | 空（其他退料不挂工单） | `C-53-02`（1/1） |

文本层逐字复核（`文本层-*.txt`）+ 目检截图 `shot-03/04/05`。三张纸的列头都是
`订单号 物料编码 材料名称 规格 单位 请领数量 实发数量 备注`。

> 取数来源：`GET/POST /api/px/slip/list` 取最近单据 → `/api/px/slip/rows` 取行；
> 登录工厂 `YJ_TEST`（测试库），**只读**，没有造数、没有改库。

## 五、文件

- `pdf-生产领料单-GD-2026-11-0038#1.pdf` — 代理真跑出来的那张纸（合成 8 行，中一刀横打，1 页）
- `pdf-文本层.txt` — `_PdfText` 抽出来的文本层（列头 + 8 行编码）
- `shot-01-browser-layer.png` — 浏览器兜底层（ego 渲染真实 `pickSlipHtml`）
- `shot-02-agent-pdf.png` — 代理 PDF 在 ego 的 PDF 阅读器里（目检八列）
- `ego/round-01.mjs` / `ego/round-02.mjs` — 第一轮截图脚本
- 第二轮（真单）：`fetch-payloads.ps1`、`payload-OTHER_PICK.json` / `payload-MAT_RET.json` /
  `payload-OTHER_RET.json`、`render-three.mjs`、`render-three.out.json`、
  `pdf-其他领料单-QTCK-20260908-01109.pdf`、`pdf-生产退料单-TL-2026-11-0013.pdf`、
  `pdf-其他退料单-TL-2026-11-0008.pdf` + 对应 `文本层-*.txt`、`shot-03/04/05-*.png`、`ego/round-03.mjs`

> ⚠ 截图里的 PDF 路径是临时目录（`%TEMP%\agent-test-20261203*\out\`），
> 复跑时按上面步骤重新生成即可；归档里的 PDF 是当次产物。
