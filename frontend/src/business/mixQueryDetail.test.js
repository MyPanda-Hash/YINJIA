/**
 * mixQueryDetail.test.js — 「混料记录扫码」投料明细必须把混料记录的明细字段全摆出来(2026-12-07)
 *
 * 用户报障(原话):「混料记录扫码,投料明细,没有把数据混料记录的明细数据全部显示出来(如比例那些)」
 *
 * 根因有两条,本测试把它们分别钉死:
 *  ① **手机页只印了 5 项**(物料名/编号/应投/实投/批次),漏了 `添加比例`、`规格型号`、`单位`、`合计`;
 *  ② **后端 `semiLookup` 只把抬头字段挑进单据对象**,`docRows` 明明算好的 `计划用量合计/实际用量合计`
 *     没带出去 ⇒ 页面拿到的是 undefined。
 *
 * 钉四件事:
 *  A. 模板里必须有:添加比例 / 规格型号 / 单位 / 应投合计 / 实投合计(且都走 tt());
 *  B. 版面不许用固定列宽表格(390px 手机会撑出横向滚动 —— 2026-12-07 实测),必须有换行容器;
 *  C. 后端 `semiLookup` 必须把两个合计字段放进每张单据;
 *  D. 明细行的键必须与 `docRows` 产出的一致(添加比例/应投重量/实投重量/物料批次/规格型号/单位)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const VUE = readFileSync(join(here, '../views/mobile/MobileMixQuery.vue'), 'utf8')
const SERVICE = readFileSync(
  join(here, '../../../backend/src/main/java/com/yinjia/mes/service/MixRecords.java'), 'utf8')

/** 只看模板与代码,不看注释(注释里正解释"以前漏了哪些",直接匹配整文件会假红) */
const tpl = VUE.replace(/<!--[\s\S]*?-->/g, '')
const docRows = SERVICE.slice(SERVICE.indexOf('public Map<String, Object> docRows'))
const lookup = SERVICE.slice(SERVICE.indexOf('public Map<String, Object> semiLookup'))

test('投料明细:比例 / 规格 / 单位 / 合计 都要显示(用户报「如比例那些」)', () => {
  assert.match(tpl, /v-if="l\.配方比例".*工艺比例/, '有配方比例快照时单列工艺比例')
  assert.doesNotMatch(tpl, /本锅应投比例|实际投料比例|MixWeighHistory/)
  for (const k of ['添加比例', '应投重量', '实投重量', '物料批次', '规格型号']) {
    assert.ok(tpl.includes(`'${k}'`) || tpl.includes(k), `明细里必须出现「${k}」`)
  }
  // 合计(后端算好、原来被 semiLookup 丢掉)
  assert.match(tpl, /计划用量合计/, '要印「应投合计」(键 = 计划用量合计)')
  assert.match(tpl, /实际用量合计/, '要印「实投合计」(键 = 实际用量合计)')
  // 单位要跟着数量印出来(kg / 支),不能只有数字
  assert.match(tpl, /l\['单位'\]/, '数量后面要带计量单位')
})

test('投料明细:文案走 tt(),不许裸中文', () => {
  const heads = ['添加比例', '应投重量', '实投重量', '物料批次', '应投合计', '实投合计']
  for (const h of heads) {
    assert.ok(tpl.includes(`tt('${h}')`), `「${h}」必须走 tt()`)
  }
})

test('投料明细:版面不许用固定列宽表格(390px 手机会横向溢出)', () => {
  assert.doesNotMatch(tpl, /class="mq-lhead"/, '固定表头的六列表格已撤掉(窄屏撑出滚动条)')
  assert.doesNotMatch(VUE, /grid-template-columns:\s*92px/, '不许再写死列宽')
  assert.match(tpl, /mq-l-fields/, '字段用可换行容器')
  // 实现里留了原因,别被后人当"样式优化"改回去
  const css = VUE.slice(VUE.indexOf('<style'))
  assert.match(css, /\.mq-l-fields\s*\{[^}]*flex-wrap:\s*wrap/, '字段容器必须允许换行')
})

test('后端 semiLookup:合计算好了就要带出去(原来只挑了抬头字段)', () => {
  assert.match(docRows, /out\.put\("计划用量合计"/, 'docRows 本来就给合计')
  assert.match(docRows, /out\.put\("实际用量合计"/, 'docRows 也产出实投合计')
  assert.match(lookup, /d\.put\("计划用量合计",\s*sheet\.get\("计划用量合计"\)\)/,
    'semiLookup 要把「计划用量合计」放进单据对象')
  assert.match(lookup, /d\.put\("实际用量合计",\s*sheet\.get\("实际用量合计"\)\)/,
    'semiLookup 要把「实际用量合计」放进单据对象')
})

test('后端 docRows 的明细键与手机页取的一致', () => {
  for (const k of ['物料编号', '物料名', '添加比例', '配方比例', '本锅应投比例', '实际投料比例', '应投重量', '实投重量', '物料批次', '规格型号', '单位']) {
    assert.ok(docRows.includes(`v.put("${k}"`), `docRows 必须产出「${k}」`)
  }
  assert.match(docRows, /v\.put\("添加比例",\s*planned\)/)
  // 添加比例必须是百分比文案(18.67%),不是 0.1867
  assert.match(docRows, /pct\(kgOf\(plan,unit\) \/ planSum\)/, '添加比例按百分比输出')
})
