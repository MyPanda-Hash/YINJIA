/**
 * 混料清单沿用「超额数量」存放允许投料误差。历史迁移、归档公式和配置字段保持兼容，
 * 新领料与混料计划按单支含量计算净用量。计算用例见 tools/verify/MixBomToleranceTest.java。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL(`../../../../${rel}`, import.meta.url), 'utf8')
const mig = read('tools/migrate-mix-bom-overage-20261208.sql')
const sync = read('backend/src/main/java/com/yinjia/mes/service/ProcBomArchiveSyncService.java')
const mixBom = read('backend/src/main/java/com/yinjia/mes/service/MixBomService.java')
const pick = read('backend/src/main/java/com/yinjia/mes/controller/MobilePickController.java')

test('① 迁移:两列 + 面板字段 + 默认 3 + 译名 + 老清单重算', () => {
  assert.match(mig, /ALTER TABLE dbo\.bs_mix_bom ADD 理论最高灌料重量g nvarchar\(50\) NULL/,
    '加「理论最高灌料重量g」列')
  assert.match(mig, /ALTER TABLE dbo\.bs_mix_bom ADD 超额数量 nvarchar\(20\) NULL/,
    '加「超额数量」列')
  assert.match(mig, /df_bs_mix_bom_overage/, '超额数量默认值约束')
  assert.match(mig, /'MIX_BOM', N'超额数量', N'超额数量%'/, '面板字段 label=超额数量%(col=超额数量)')
  assert.match(mig, /\$\.headDefaults\."超额数量%"/, '新单表头默认 3')
  assert.match(mig, /ROUND\(p\.pour \* r\.ratio, 2\)/, '老清单按 理论最高灌料重量 × 比例 重算')
  assert.match(mig, /'zh-TW'/, '译名含 zh-TW(至少 en + 九语言)')
})

test('② 归档同步:单支含量g = contentOf(理论最高灌料重量, 添加比例, 源单值)', () => {
  assert.match(sync, /String content = contentOf\(pour, str\(r\.get\("ratio"\)\), str\(r\.get\("content"\)\)\)/,
    '归档时按表头理论最高灌料重量 × 行添加比例 重算,算不出退回源单值')
  assert.match(sync, /static String contentOf\(String pour, String ratio, String fallback\)/,
    'contentOf 是唯一公式实现')
  assert.match(sync, /\[理论最高灌料重量g\] = \?/, '新列回填:理论最高灌料重量g')
  assert.match(sync, /\[超额数量\] = \?/, '新列回填:超额数量(覆盖时保留现场调过的值)')
  assert.match(sync, /X烧结工艺清单没有.*理论最高灌料重量/s, 'X烧结没有该列,保留源单单支含量g')
})

test('③ 领料和扫码按净用量计算，允许投料误差单独下发', () => {
  assert.match(mixBom, /v\.put\("允许误差百分比", parseTolerance\(overText\)\)/)
  assert.match(mixBom, /DEFAULT_TOLERANCE_PERCENT = 3/)
  assert.match(mixBom, /v\.put\("单支需求g", grams\)/)
  assert.match(mixBom, /v\.put\("标准用量", toStockQty\(grams, unit\)\)/)
  assert.match(pick, /MixBomService\.netRequirement\(unit, qtyBase\)/)
  assert.doesNotMatch(pick, /含超额/)
})
