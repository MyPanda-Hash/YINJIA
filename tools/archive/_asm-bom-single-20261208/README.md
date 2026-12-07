# 组装物料清单「一个产品(同工序)只留一张」取证 2026-12-08

用户口径(原话):
1. 「组装物料清单是金蝶同步的吗?」
2. 「混料和组装要同步,保证扫码领料的时候,生成的领料单根据的bom是最新的bom。多个bom不能取旧版。」

完整说明见 [`docs/development/组装物料清单-只保留最新一张-20261208.md`](../../../docs/development/组装物料清单-只保留最新一张-20261208.md)。

## 结论速览

- **组装物料清单不是金蝶实时同步**:由 `tools/migrate-asm-bom-data-full-20261105.sql` 一次性导入
  (正式库 827 张 / 3640 行,`来源=金蝶BOM引出列表_20261019174847`),此后只有「组装工艺清单归档」会改它。
- 改前同产品多张:正式库 10 个产品、测试库 11 个产品(金蝶 V0001/V0002 两版并存)。
- 改法与混料 2026-12-04 口径一致:**保留「扫码领料会选中的那张」(未停用 → 默认BOM=是 → 版本号 →
  单号),其余作废(软删留档)** ⇒ 领料取到的 BOM 内容不变,只是旧版不再并列。
- 改后两账套均 **0 个产品多张**(正式库 827 → 817 张活清单,作废 10;测试库 855 → 844,作废 11)。

## 本目录文件

| 文件 | 用途 |
|---|---|
| `AsmBomDedupeProbe.java` | **E2E 探针**(服务层直调 `ProcBomArchiveSyncService`):在测试账套造两张活清单 + 一张已归档组装工艺清单,断言同步后只剩 1 张、旧版被作废、回填幂等;跑完自清(残留 0)。硬闸门:只允许 `HSDZ_MES_TEST` |
| `q1.sql` | 两面板「同产品多张」计数(改前/改后都能用) |
| `q2.sql` | `bs_asm_bom` 的来源分布 / `bs_mix_bom` 行数 / `yj_doc_status` 的归档状态 |
| `q4.sql` | 工序与默认BOM 分布 + 同产品多张明细(标出「领料选中序」与「版本新序」) |
| `q5.sql` | 13 张「默认BOM=是」清单是不是各自产品里最旧的那张(结论:都是一张/产品) |
| `q6.sql` | 被迁移作废的清单清单(`cancel_by = migration(组装清单只保留一张)`) |

## 复跑

```powershell
# 探针(需 SQL 口令;仓库根执行,先 mvn compile 过一次)
$env:YINJIA_SQL_PASS='***'
$cp = "backend\target\classes;" + (Get-Content _scratch\cp.txt -Raw).Trim()   # cp.txt 由 mvn dependency:build-classpath 生成
java -Dstdout.encoding=UTF-8 -cp $cp tools\archive\_asm-bom-single-20261208\AsmBomDedupeProbe.java HSDZ_MES_TEST yinjia $env:YINJIA_SQL_PASS

# 只读查询
cd tools
java -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar SqlRunner.java "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;loginTimeout=10" yinjia env archive\_asm-bom-single-20261208\q1.sql
```

## 2026-12-08 实测输出(测试账套探针)

```
造数:ZZ-PROBE-ASM-2601 两张活清单 V0001(默认BOM=是,2 行) / V0009(3 行)
      + 已归档组装工艺清单 AP-PROBE-2601(版本号 V0010,BOM 表 2 行)
[工艺清单→组装物料清单] AP-PROBE-2601 → 覆盖 ZZPROBE-ASM-V0001:删旧行 2 行
[工艺清单→组装物料清单] 产品 ZZ-PROBE-ASM-2601 另有 1 张旧清单已作废(只保留 ZZPROBE-ASM-V0001)
改后:活清单张数 = 1,来源 = 组装工艺清单 AP-PROBE-2601,版本号 = V0010,行数 = 2
backfillArchived 重放:仍指向同一张(幂等)
清理:残留 BOM 行 0 / 残留工艺清单行 0 / 残留状态行 0
[PASS]
```
