/**
 * 纸面「自动百分比」格单测(2026-12-03,不合格品处理单(来料) QC_TC_IN 图一)。
 *
 * 用户口径:「按百分比自动计数,按填入不合格数量的百分比计数」。
 * 钉住三件事:
 *   ① 「总数量」是「数量+单位」串(2000kg / 1,200 pcs)也要能取到数;
 *   ② 格式化与后端生单逐字一致(1 位小数、去多余 0、带 %);
 *   ③ **算不出来时返回空串**(调用方保留原值),不要写死成 '0%' 或 'NaN%'。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { autoPercentCells, leadingQty, ratioPercentText } from './sheetAutoRatio.js'
import { qcSheetCfgs } from './docSheetConfigs.js'

const VUE = readFileSync(new URL('./DocSheet.vue', import.meta.url), 'utf8')

test('leadingQty:数量+单位 / 千分位 / 小数都能取到数', () => {
  assert.equal(leadingQty('2000kg'), 2000)
  assert.equal(leadingQty('2000 kg'), 2000)
  assert.equal(leadingQty('1,200 pcs'), 1200)
  assert.equal(leadingQty('40.5kg'), 40.5)
  assert.equal(leadingQty('100'), 100)
  assert.equal(leadingQty(2000), 2000)
  // 取不到数 = null(空串 / 纯单位 / null)
  assert.equal(leadingQty(''), null)
  assert.equal(leadingQty('kg'), null)
  assert.equal(leadingQty(null), null)
})

test('ratioPercentText:百分比 = 不合格品数量 ÷ 总数量(与后端生单同口径)', () => {
  // 后端:trimZero(round(bad/tot*1000)/10.0) + '%'
  assert.equal(ratioPercentText(2000, '2000kg'), '100%')   // 图一那张:2000/2000
  assert.equal(ratioPercentText(40, '100kg'), '40%')
  assert.equal(ratioPercentText(0, '100kg'), '0%')
  assert.equal(ratioPercentText(1, '3kg'), '33.3%')        // 保留 1 位小数
  assert.equal(ratioPercentText(2, '3kg'), '66.7%')
  assert.equal(ratioPercentText('40', '100'), '40%')       // 字符串入参(接口返回的 decimal 常是串)
})

test('ratioPercentText:算不出来返回空串(调用方保留原值,不写 0%/NaN%)', () => {
  assert.equal(ratioPercentText('', '100kg'), '')
  assert.equal(ratioPercentText(40, ''), '')
  assert.equal(ratioPercentText(40, '0kg'), '')
  assert.equal(ratioPercentText(null, null), '')
  assert.ok(!ratioPercentText(40, '0kg').includes('NaN'))
})

test('QC_TC_IN 纸面:不合格品比例格声明了 autoPercent,且分子分母指向真实数据键', () => {
  const cells = autoPercentCells(qcSheetCfgs.QC_TC_IN)
  assert.equal(cells.length, 1, 'QC_TC_IN 应恰有 1 个自动百分比格')
  assert.equal(cells[0].key, '不合格品比例')
  assert.equal(cells[0].autoPercent.num, '不合格品数量')
  assert.equal(cells[0].autoPercent.den, '总数量')
  // 其它纸面不该被误伤(目前只有这张单要自动计数)
  for (const [code, cfg] of Object.entries(qcSheetCfgs)) {
    if (code === 'QC_TC_IN') continue
    assert.equal(autoPercentCells(cfg).length, 0, `${code} 不该有自动百分比格`)
  }
})

test('渲染层:自动格不给输入框(只读展示),监视器只在可编辑态写回', () => {
  // 模板里 autoPercent 分支排在 editable 的 el-input 之前 ⇒ 编辑态也不是输入框
  const idxAuto = VUE.indexOf('v-else-if="c.autoPercent"')
  const idxInput = VUE.indexOf('v-else-if="editable"', idxAuto === -1 ? 0 : idxAuto)
  assert.ok(idxAuto > 0, '模板缺少 c.autoPercent 分支')
  assert.ok(idxInput > idxAuto, 'c.autoPercent 分支必须在通用输入框分支之前')
  assert.match(VUE, /import \{ autoPercentCells, ratioPercentText \} from '\.\/sheetAutoRatio'/)
  assert.match(VUE, /const autoRatioCells = computed\(/, '缺少 autoRatioCells')
  assert.match(VUE, /if \(!props\.editable\) return/, '只读态不许改写历史数据')
})
