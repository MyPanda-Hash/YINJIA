/**
 * 扫码混料明细页的守卫(2026-11-19 用户口径):
 *   「手机扫码混料,扫物料码解锁后,不能手动填写数据,应该实时抓取电子秤的数据。
 *    等他们确认数量无误后再点击确认就可以。」
 *
 * 钉住四件事,防止以后有人"顺手把输入框加回来":
 * ① 页面里不存在可编辑的数量控件(没有 el-input-number / 没有 curQty / 没有「取秤」按钮);
 * ② 实投重量是**只读实时读数**(data-test="mix-live-qty" + liveQty 绑定);
 * ③ 「确认」写的必须是**当下这一秤**(saveQty 用 liveQty,不是任何本地输入值);
 * ④ 读数不稳定/取不到时按钮点不亮(canConfirm 含 scaleOk 与 liveQty > 0);
 * ⑤ 轮询 1 秒一抓,且新增文案 en/ja 都有译名(否则切语言会掉回中文)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const vue = readFileSync(new URL('./MobileMixDoc.vue', import.meta.url), 'utf8')
const scale = readFileSync(new URL('./useMixScale.js', import.meta.url), 'utf8')
const en = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')
const ja = readFileSync(new URL('../../i18n/locales/ja.js', import.meta.url), 'utf8')

test('页面没有可编辑的数量控件(不能手填)', () => {
  // 只看模板段:CSS 里 .mp-row :deep(.el-input-number) 是与生产领料共用的行样式,不算输入控件
  const tpl = vue.slice(0, vue.indexOf('<script setup>'))
  assert.equal(tpl.includes('el-input-number'), false, '实投重量不许是输入框')
  assert.equal(vue.includes('curQty'), false, '旧的 curQty 双向绑定必须彻底删掉')
  assert.equal(vue.includes('takeScale'), false, '「取秤」按钮也去掉:数字本来就一直跟着秤跳')
  assert.equal(vue.includes('scaleLoading'), false, '取秤按钮的 loading 状态应一并删除')
})

test('实投重量是只读实时读数', () => {
  assert.doesNotMatch(vue, /电子秤当前读数/, '不要把扫码时的重量留在顶部静态提示中')
  assert.match(vue, /data-test="mix-live-qty"/, '缺少实时读数容器')
  assert.match(vue, /liveQty > 0 \? fmtWeight\(liveQty, cur.单位\) : '—'/, '读数区按 kg 渲染 liveQty')
  const at = vue.indexOf('const liveQty = computed(')
  assert.ok(at > 0, '缺 liveQty')
  const seg = vue.slice(at, at + 400)
  assert.match(seg, /scaleOk\.value/, 'liveQty 必须受稳定判定约束')
  assert.match(seg, /scaleVal\.value > 0/, 'liveQty 必须来自电子秤读数')
})

test('「确认」写入的是当下秤值', () => {
  const at = vue.indexOf('async function saveQty()')
  assert.ok(at > 0, '缺 saveQty')
  const seg = vue.slice(at, vue.indexOf('function cancelLock()', at))
  assert.match(seg, /const qty = liveQty\.value/, '确认必须取当前实时读数')
  assert.match(seg, /qty,[\s\S]*batch: cur\.value\.批号/, '请求体用量必须是这份秤值')
  assert.match(seg, /const line = cur\.value\s+applyConfirm\(rows\.value, \{ code: line\.编码, qty,/, '本地回填也要用同一份秤值')
  assert.match(seg, /markUsed\(snapshot\)/, '已记录秤值不能重复确认')
  assert.match(seg, /if \(row\.待投 > 0\)[\s\S]*?请求号: finishRequestId\(\)/, '未投足允许下一秤并更换请求号')
})

test('读数不稳定/取不到时确认按钮点不亮', () => {
  const at = vue.indexOf('const canConfirm = computed(')
  assert.ok(at > 0, '缺 canConfirm')
  const seg = vue.slice(at, at + 260)
  assert.match(seg, /liveQty\.value > 0/, '没读数不许确认')
  assert.match(seg, /scaleOk\.value/, '不稳定不许确认')
  assert.match(vue, /:disabled="!canConfirm"/, '按钮必须绑 canConfirm')
})

test('电子秤 1 秒一抓(实时)', () => {
  assert.match(vue, /useMixScale\(computed\(\(\) => !readOnly.value\)\)/)
  const at = scale.indexOf('function startScalePolling()')
  assert.ok(at > 0, '缺 startScalePolling')
  const seg = scale.slice(at, at + 300)
  assert.match(seg, /setInterval\(readScale, 1000\)/, '用户要的是实时读数,轮询间隔应为 1 秒')
})

test('混料与复称共用专用称重接口，不请求整页设备、报警和流水', () => {
  const semi = readFileSync(new URL('./MobileSemiPrintDoc.vue', import.meta.url), 'utf8')
  assert.match(semi, /useMixScale\(computed\(\(\) => !!docNo.value && !piece.value\)\)/)
  assert.match(scale, /request\.get\('\/dc\/scale'/)
  assert.doesNotMatch(scale, /\/dc\/monitor/)
  assert.match(semi, /if \(!snapshot \|\| !canAppend.value\) return/)
  assert.match(vue, /if \(!snapshot\) return/)
  assert.match(semi, /markUsed\(snapshot\)/)
})

test('新增文案 en / ja 都有译名', () => {
  const keys = [
    '实时',
    '核对净重后记入本秤。',
    '请扫描配方原料或可替代料，重量由电子秤实时读取。',
    '同一物料可分次称重，每次只称新增的净重。',
    '未达标物料 {n} 项。少投请补称，多投请撤回上一秤。',
  ]
  for (const k of keys) {
    assert.ok(vue.includes(k), `页面上应出现文案「${k}」`)
    assert.ok(en.includes(`'${k}'`), `en.js 缺译名:${k}`)
    assert.ok(ja.includes(`'${k}'`), `ja.js 缺译名:${k}`)
  }
  for (const [, k] of scale.matchAll(/tt\('([^']+)'\)/g)) {
    assert.ok(en.includes(`'${k}'`), `en.js 缺读秤译名:${k}`)
    assert.ok(ja.includes(`'${k}'`), `ja.js 缺读秤译名:${k}`)
  }
})

test('手机扫码、续称及明细均隐藏误差与上下限，保留工艺比例和合格提示', () => {
  const template = vue.split('<script')[0]
  assert.doesNotMatch(template, /允许误差|允许范围|允许上限|允许下限|rangeText|±/)
  assert.match(template, /工艺比例/)
  assert.match(template, /投料合格/)
})
