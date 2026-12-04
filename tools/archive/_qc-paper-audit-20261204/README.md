# 质量单据长文本显示 / 打印审计取证(2026-12-04)

对应文档:`docs/development/质量单据-长文本显示与打印审计-20261204.md`

## 结论

在**测试账套 `YJ_TEST`** 各建一张草稿、注入长文本,再 `Page.printToPDF` 渲染成图看断句:

| 单据 | 实测结果 |
|---|---|
| 出厂检验报告 `QC_OQC_REPORT` | 抬头「客户名称/产品规格」+「检验结论」在纸上被输入框裁断(`oqc-long-p1.png`) |
| 不合格品处理单(制程)`QC_BHC` | 章节「问题描述」478 字只印前 3 行,textarea 滚动条也印上纸,尾段丢失(`bhc-long-p1.png`) |
| 出货检验(功能)`QC_PROC_INSP` | 抬头 规格型号/检验方案 输入框 117px / 内容 1019px(`proc-long.png`) |
| 检验委托单 `INSP_COMMISSION` | 检验依据 671/1118px、委托单位地址 280/442px(`commission-long.png`) |
| 首件检验单 `QC_FIRST_INSP` | 抬头/标准行 textarea 固定 4/6 行(代码判据,`first-long.png` 为空草稿) |

> ⚠ 判断「打印有没有截断」必须看渲染图。Chrome 的 PDF **文本层会保留被输入框裁掉的文字**,
> 只搜 `get_text()` 会误判成"没截"(`_check.py` 就是踩了这个坑:OQC 的 END-MARK 在文本层里有、
> 纸上却没有)。

## 脚本

| 脚本 | 作用 |
|---|---|
| `round-19.mjs` | 首次 OQC + BHC 造数打印(短文本,作对照) |
| `round-21.mjs` | BHC 章节正文 478 字 → `bhc-long.pdf`(只印 3 行) |
| `round-22.mjs` | OQC 抬头 3 个长字段 + 检验结论 → `oqc-long.pdf`;量 input `clientWidth/scrollWidth` |
| `round-23.mjs` | 出货检验 / 检验委托单 / 首件检验单 长文本控件量宽(屏幕证据) |
| `_render*.py` | PDF 转 PNG(`pymupdf`) |

复跑:

```powershell
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_qc-paper-audit-20261204/round-22.mjs')"
python _render22.py
```

每个脚本都在同一轮里点「删除」并确认;若中途异常退出,重跑前先到面板删掉第 1 张空草稿。

## 修复后(2026-12-04,`field-sizing: content` 打印撑高文本域)

| 用例 | 结果 | 证据 |
|---|---|---|
| 不合格品处理单(制程) 问题描述 478 字 | 全文打印、无滚动条、2 页 | `bhc-fixed.pdf` / `bhc-fixed-p1.png` / `bhc-fixed-p2.png` |
| 检验委托单 备注+检验项目及要求 各 600 字 | 全文打印、1 页 | `commission-fixed.pdf` / `commission-fixed-p1.png` |

复跑:`round-25.mjs`(BHC)、`round-26.mjs`(委托单);PDF 转图 `_render25.py` / `_render26.py`。

## 数据边界

- 只在**测试账套**造单,不碰正式账套;单据内容为占位长文本,不含真实业务数据。
- 脚本通过 `el.__vueParentComponent.props.head` 直写字段(带 `emit('dirty')`),再点「保存」/「删除」;
  这是造数捷径,不代表产品交互。

## 单行截断字段(2026-12-04 同日)

给可能写长的单行 input 补了 `:title`(悬停查看全文),实测出厂检验报告「规格型号」native input 的
title = 完整 60 字(脚本 `round-27.mjs`)。未动的:首件数据格、巡线 12 列、数量/日期/编码等短字段。
单行 input 打印仍只印可见片段,本次只解决屏幕查看。

## DocSheet 局部指令(2026-12-04)

`el-input :title` 在 DocSheet 的 pairs 格实测落成 `title=""`;改用局部指令 `v-title-text`
直接写原生 input/textarea 的 title。`round-30.mjs` 验证「产品规格」input title = 完整值。

## 单行长字段改多行(2026-12-04 同日)

出厂报告 客户名称/产品名称/规格型号/检验结论、出货检验 产品型号/抽检方案、委托单 名称地址/检验依据、
质量单据 产品规格/异常产品规格 改成多行域;打印由 field-sizing 撑高。
`round-32.mjs` 取证:OQC/委托单/BHC 的长文本全部印出(END-CUST/END-LONG/END-ADDR 可见)。
DocSheet pairs 多行格打印改用 `.q-print-text` 文字层(避免 Chrome 印出控件边框)。

## 打印比例(2026-12-04)

出厂检验报告整表 `zoom: 0.85` → 长文本也 1 页(round-35 实测 0.85 是一页临界,1.0 为 2 页);
质量单据保持 0.78,长章节允许分页(完整优先)。取证 `oqc-fixed2-p1.png`(1 页、END 标记齐全)。
