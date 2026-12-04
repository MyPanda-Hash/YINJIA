# 混料物料清单「一个产品只有一张 + 最新配方覆盖」(2026-12-04)

> 用户口径(原话):「混料物料清单要是通过烧结工艺清单的成型配方回填的,现在要是一个物料有多个配方,
> 按最新的配方来覆盖。混料物料清单只保留一个bom。烧结工艺清单保持现在不变。」

契约文档 = `docs/development/工艺清单归档同步基础数据清单-20261118.md` §十(改动后本文只放取证)。

## 一、改了什么

| 位置 | 改动 |
|---|---|
| `ProcBomArchiveSyncService.syncSinterProc` | 定位目标清单的 SQL 去掉 `b.[烧结类型]` ⇒ 一个产品只有一张;`烧结类型/来源单号/版本号` 随本次源单重写;写完调 `cancelOtherMixDocs` |
| `ProcBomArchiveSyncService.backfillArchived` | 混料侧改为 `latestSinterByProduct()`:每产品只回填「最近归档」那张(`yj_doc_status.update_at` 倒序 → 版本号 → 单号);定位阶段异常只记结果,不再 500 |
| `ProcBomArchiveSyncService.cancelOtherMixDocs` | 同产品多余清单只写 `yj_doc_status.canceled='Y'`(+cancel_by/cancel_at),**行数据留档不删** |
| `MixBomService.of` | 排序从「烧结工艺清单优先」改成 `版本号 DESC → 单据编号 DESC`(遗留多张时取最新) |
| `tools/migrate-mix-bom-single-per-product-20261207.sql` | 存量合并 + 列/表中文说明改写 |

**没动**:烧结工艺清单 / X烧结工艺清单两张面板(多版本多单据、审批流、字段)完全不变。

## 二、验证证据

### 2.1 迁移脚本两账套

```
HSDZ_MES      : == migrate-mix-bom-single-per-product-20261207.sql ==  [OK] 8 batches
HSDZ_MES_TEST : == migrate-mix-bom-single-per-product-20261207.sql ==  [OK] 8 batches
```

两库当前均**没有**同产品多张清单(作废 0 行);`yj_schema_log` 各落一行;
列注明/表注明已改成新口径(实库 `sys.extended_properties` 已核对,见下):

```
产品编号(取自烧结单表头「产品编号」,**写入前去掉末尾 -tb 后缀**;2026-12-04 起它是本表的**唯一定位键**
        —— 一个产品只有一张清单,最新归档的那张配方覆盖它)
烧结类型(来源标记:烧结工艺清单 = 来自 RD_MOLD_PROC,X烧结工艺清单 = 来自 RD_X_SINTER;**不是定位键**
        —— 2026-12-04 起一个产品只有一张清单,谁最新归档这张显示谁)
```

### 2.2 去重逻辑实测(测试账套,验完已清理)

脚本:`fixture-dup-test-1-create.sql`(造夹具)→ 跑迁移 → `fixture-dup-test-2-check.sql`(看结果)
→ `fixture-dup-test-3-idempotent-cleanup.sql`(重跑验幂等 + 清理)。

夹具 = 同产品 `ZZ-DEDUP-TEST` 两张清单:

| 清单 | 烧结类型 | 源单 | 源单归档时间 | 迁移后 |
|---|---|---|---|---|
| `MIX-DEDUP-OLD` | 烧结工艺清单 | FIX-SINTER-OLD | 2026-11-01 | **已作废**(`cancel_by=migration(混料清单只保留一张)`) |
| `MIX-DEDUP-NEW` | X烧结工艺清单 | FIX-SINTER-NEW | 2026-12-01 | 保留 |

重跑同一脚本,结果不变(幂等);清理后残留清单 0 / 残留状态 0。

### 2.3 改后 SQL 逐条可执行

`q-verify-sql.sql` = 新代码里那几条 SQL 的原文(参数换成字面量),在正式库上直接跑:
`archivedSinterDocs` ×2 面板 / 目标清单定位 / `cancelOtherMixDocs` 候选 / `MixBomService.of` /
`MixBomService.linesOf` —— 全部执行通过(表当前为空,结果为 0 行属正常)。
`cancelOtherMixDocs` 的 MERGE 另在同一库用事务 + ROLLBACK 试跑:语法通过、探针行 0 残留。

### 2.4 代码侧

- `frontend/src/core/views/mixBomSinglePerProduct.test.js`:5 条源码断言全绿
  (定位键不含 烧结类型 / 作废走软删 / 回填取最新 / 取数端不再烧结优先 / 不给归档入口加"旧就不写"的闸);
- `mvn -o -DskipTests compile`:`Compiling 189 source files` → **BUILD SUCCESS**;
- 未重启 8090(当前跑的是旧 jar;要让改动生效需重新打包换 jar)。

## 三、「最新」为什么按归档时间

- 归档那一刻写的就是它(`markArchived` 是唯一归档入口,四条路都汇到它);
- 回填要用 `yj_doc_status.update_at`,**不能用 `archived_at`** —— 那列仅首次归档写入(CASE 保首次),
  改版后再归档不覆盖,拿它判新旧会让"重新归档"永远排在后面(与 `ButtonService.specDriftState`
  同一处踩坑口径);
- 刻意**不加**「比现有版本旧就不写」的闸:静默跳过会让 BOM 停在旧配方且现场查不出原因;
  写进去看得见,要退回就重新归档旧单或跑 `POST /api/px/procBom/resync` 重算。
