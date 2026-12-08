/**
 * mixBomOverage.test.js —— 混料物料清单「超额数量% + 理论最高灌料重量 × 添加比例」
 *
 * 【用户口径】2026-12-08:
 *   「1.在当前这个混料物料清单中增加一个可以调整超额数量默认为百分之3
 *    2.按照当前的理论最高灌料重量*各个物料的比例得出的最终的单只比例重量,然后再乘订单数。」
 *
 * 【为什么用源码断言】这是「迁移 + 后端归档同步 + 取数端」三处协同的口径:
 *   迁移只加列/字段不够(老清单不会自己重算),归档同步不按新公式写也没用,
 *   取数端不乘超额则现场改了 3% 也不生效。真跑一遍要起 Spring + 造烧结单走归档,
 *   这里钉住三条最容易漏/被改回去的线。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL(`../../../../${rel}`, import.meta.url), 'utf8')
const mig = read('tools/migrate-mix-bom-overage-20261208.sql')
const sync = read('backend/src/main/java/com/yinjia/mes/service/ProcBomArchiveSyncService.java')
const mixBom = read('backend/src/main/java/com/yinjia/mes/service/MixBomService.java')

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

test('③ 取数端:标准用量 = 单支含量g × (1 + 超额%/100),并单列单支需求g', () => {
  assert.match(mixBom, /overagePercent\(overText\)/, '超额按行读')
  assert.match(mixBom, /grams \* \(1d \+ overPct \/ 100d\)/, '单支需求g 乘超额')
  assert.match(mixBom, /v\.put\("单支需求g"/, '回给领料/扫码的键')
  assert.match(mixBom, /v\.put\("标准用量", round6\(usage\)\)/, '标准用量已含超额(两端共用)')
  assert.match(mixBom, /DEFAULT_OVERAGE_PCT = 3d/, '默认 3%')
})
