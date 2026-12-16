import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import { productionOptions } from './moldStandards.js'
import { en, ja } from '../../i18n/moldQuality.js'

const src = readFileSync(new URL('./QcProcInspWoPicker.vue', import.meta.url), 'utf8')

test('首件版本选择器只展开无绑定版本的候选，保留工单行及准入值', () => {
  const versions = [{工艺清单单号:'MP01', 工艺版本:'A'}, {工艺清单单号:'MP02', 工艺版本:'B'}]
  const base = {工单号:'GD1', 工单行号:3, 可开单:true, 可选工艺:versions}
  const locked = {...base, 工单行号:4, 工艺清单单号:'MP01'}
  const rows = productionOptions({list:[base, locked], totalSize:2})
  assert.equal(rows.length, 3)
  assert.deepEqual(rows.map(r => [r.工单行号, r.工艺清单单号, r.可开单]), [
    [3,'MP01',true], [3,'MP02',true], [4,'MP01',true],
  ])
  assert.equal(base.工艺清单单号, undefined)
  assert.equal(rows[2], locked)
})

test('桌面选单仅首件模式扩展版本，失效绑定不能直接确认', () => {
  const { descriptor, errors } = parse(src)
  assert.deepEqual(errors, [])
  assert.ok(compileScript(descriptor, {id:'qc-picker', inlineTemplate:true}).content)
  assert.match(src, /isFirst\.value \? productionOptions\(data\)/)
  assert.match(src, /isFirst\.value \? \{ 工艺清单单号: cur\.value\.工艺清单单号/)
  assert.match(src, /const canConfirm = computed\(\(\) => !expired\.value/)
  assert.match(src, /saving\.value \|\| loading\.value \|\| expired\.value/)
  assert.match(src, /total\.value = data\?\.totalSize/)
  assert.match(src, /unwrapStrict\(await request\.get\(.+\/woLines/)
  assert.match(src, /unwrapStrict\(await request\.post\(.+\/fromWoLine/)
})

test('桌面工艺版本列及失效提示有中英日显示路径', () => {
  for (const label of ['工艺清单单号','工艺版本','关联工艺失效','未匹配工艺清单']) {
    assert.ok(src.includes("tt('" + label + "')"))
    assert.ok(en[label] && ja[label])
  }
})
