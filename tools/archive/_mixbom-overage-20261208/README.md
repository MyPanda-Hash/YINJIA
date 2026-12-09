# 混料物料清单 · 超额数量% + 理论最高灌料重量 × 添加比例(2026-12-08)

> 口径与实现说明见 `docs/development/混料物料清单-超额数量与理论最高灌料重量-20261208.md`。
> 本目录是取证/探针脚本,已随任务提交;临时造的数据已删干净。

## 结论(本地两账套)

| 项 | 结果 |
|---|---|
| 迁移 `migrate-mix-bom-overage-20261208.sql` | 两账套 `[OK] 3 batches`;`yj_schema_log` 各 1 行 |
| `bs_mix_bom` 新列 | `理论最高灌料重量g` / `超额数量` 各 1;默认约束 `df_bs_mix_bom_overage` |
| `MIX_BOM` 字段 | `理论最高灌料重量g`(header 75 只读)、`超额数量%`(col=超额数量,header 80 可编辑) |
| 译名 | 2 标签 × 10 语言(含 zh-TW);存量 en 中文值已更正 |
| 新单默认 | `yj_panel.config.headDefaults."超额数量%" = "3"` |
| 老清单回填 | `HSDZ_MES` 5 行补 3;理论最高灌料重量为空(本地源单无值)⇒ 单支含量g 保持原值 |

## 公式直测(ContentCalcProbe)

```
PASS pour=160.3 ratio=39.00% -> 62.52
PASS pour=160.3 ratio=25%    -> 40.08
PASS pour=160.3 ratio=28.00% -> 44.88
PASS pour=160.3 ratio=8%     -> 12.82
PASS pour=           39%    -> 58.27(退回源单值)
PASS pour=160.3 ratio=abc    -> 58.27(退回源单值)
```

## 归档同步全链路(SyncProbe + 临时归档单)

在 `HSDZ_MES_TEST` 造了一张已归档烧结单 `ZZ-MP-OVERAGE-TEST`(表头 160.3、
行 58.27/37.35/41.83/11.95)与目标清单 `ZZ-MIX-OVERAGE-TEST-01`,直接 new
`ProcBomArchiveSyncService` 调用 `syncSinterProc("RD_MOLD_PROC", ...)`:

```
[烧结工艺清单→混料物料清单] ... → 覆盖 ZZ-MIX-OVERAGE-TEST-01:删旧行 1 行(超额数量 3%)
[烧结工艺清单→混料物料清单] ... 回填 理论最高灌料重量g=160.3 / 超额数量=3% (4 行)
结果=成功, 写入行数=4
```

落库结果:单支含量g = 62.52 / 40.08 / 44.88 / 12.82(合计 160.30);
把表头超额改成 5 后再归档,覆盖后仍是 5%(没被重置回 3%)。

## 取数端(MixBomProbe,直接 new MixBomService.rowsOf)

```
A-32-13 kg 含量=62.52 超额=3 单支需求=64.3956 标准用量=0.064396
A-48-26 g  含量=40.08 超额=3 单支需求=41.2824 标准用量=41.2824
A-32-26 kg 含量=44.88 超额=3 单支需求=46.2264 标准用量=0.046226
3-01-16-0012 kg 含量=12.82 超额=3 单支需求=13.2046 标准用量=0.013205
单支需求g 合计=165.1090   (160.30 × 1.03)
```

超额改 5 → 合计 168.3150;超额清空 → 回落 3%(165.1090)。临时数据已删
(`37-clean.sql`,复核 4 张表计数全 0)。

## 复跑

```powershell
cd tools
$env:YINJIA_SQL_PASS='<口令>'
& $JAVA -cp lib\mssql-jdbc.jar DbSync.java run migrate-mix-bom-overage-20261208.sql
$env:YINJIA_SQL_DB='HSDZ_MES_TEST'
& $JAVA -cp lib\mssql-jdbc.jar DbSync.java run migrate-mix-bom-overage-20261208.sql

# 探针(需先 mvn compile;两账套都能跑,写库探针只在测试库)
$cp = "backend\target\classes;" + (Get-Content backend\target\cp.txt -Raw).Trim()
& $JAVAC -cp $cp -d tools\archive\_mixbom-overage-20261208\classes tools\archive\_mixbom-overage-20261208\ContentCalcProbe.java
& $JAVA -cp "tools\archive\_mixbom-overage-20261208\classes;$cp" com.yinjia.mes.service.ContentCalcProbe
```

## 远端正式库预览(只读,未写)

`38-remote-preview.sql` 直连 36.140.66.163 / HSDZ_MES 按同一公式预演
`MIX-2026-12-0004`(未改动任何数据):

| 行 | 物料 | 比例 | 旧单支含量g | 新单支含量g |
|---|---|---|---|---|
| 1 | YJ-TJHZ-001 | 39.00% | 58.27 | **62.52** |
| 2 | PS-3 | 25.00% | 37.35 | **40.08** |
| 3 | YJ-ZX-003 | 28.00% | 41.83 | **44.88** |
| 4 | YJ-SLD-009 | 8.00% | 11.95 | **12.82** |

理论最高灌料重量g = 160.3,新单支含量合计 = 160.30。

## 注意

- 本地 8090 的 jar 是改造前的(打包时文件被运行中的进程占用),本轮只做代码编译 +
  独立探针;要使 8090 生效需 `rebuild-prod.ps1` 停-打包-启动。
- 远端正式库(36.140.66.163)本轮**未执行迁移/未换 jar**,部署步骤见口径文档 §六。
  只跑迁移不换 jar 会让面板出现「超额数量%」但领料不乘它(旧 jar 不读),所以两者要一起上。
