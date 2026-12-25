import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'
import { loadWorkSummary } from './workReportSummary.js'

const row = (id, qty, name = '甲', code = '001', date = '2026-12-08') =>
  ({ id, 单据日期: date, 产品编码: code, 报工人: name, 报工数量: qty })

const source = file => readFileSync(new URL(file, import.meta.url), 'utf8')
test('报工汇总界面词条均有英语和日语译名', () => {
  const vue = source('./WorkReportSummary.vue') + source('./WorkReportTable.vue')
  const labels = new Set([...vue.matchAll(/tt\('([^']+)'\)/g)].map(m => m[1]))
  for (const name of ['报工汇总', '日期', '产品编号', '报工人', '报工数量', '总数量']) assert.ok(labels.has(name))
  for (const label of labels) {
    assert.ok(en.biz[label] && en.biz[label] !== label, label)
    assert.ok(ja.biz[label] && ja.biz[label] !== label, label)
  }
})

test('按日期倒序和产品编号自然排序，合计与服务端保持六位精度', async () => {
  const list = [
    row(1, 0.00004), row(2, 0.00004), row(3, 0.1, '乙', '010'),
    row(4, 0.2, '甲', '002', '2026-12-09'), row(5, 0, '丙', '002'),
  ]
  const summary = await loadWorkSummary(() => ({ list, totalSize: 5, sums: { 报工数量: 0.30008 } }))
  assert.deepEqual(summary.rows.map(g => [g.date, g.product, g.total]), [
    ['2026-12-09', '002', 0.2], ['2026-12-08', '001', 0.00008],
    ['2026-12-08', '002', 0], ['2026-12-08', '010', 0.1],
  ])
})

async function renderTable(summary, page = 1, locale = 'zh-CN') {
  const { descriptor } = parse(source('./WorkReportTable.vue'))
  const dict = locale === 'en' ? en.biz : locale === 'ja' ? ja.biz : {}
  const labels = [...descriptor.template.content.matchAll(/tt\('([^']+)'\)/g)].map(m => m[1])
  const translations = Object.fromEntries(labels.map(key => [key, dict[key] || key]))
  const code = compileScript(descriptor, { id: 'work-table', inlineTemplate: true }).content
    .replaceAll(/from ['"]vue['"]/g, 'from ' + JSON.stringify(import.meta.resolve('vue')))
    .replace("import { tt } from '@/i18n'", `const tt = key => (${JSON.stringify(translations)})[key]`)
  const mod = await import('data:text/javascript,' + encodeURIComponent(code))
  return renderToString(createSSRApp(mod.default, { summary, page, pageSize: 20 }))
}

test('同组跨明细行合并日期、产品、总数量，整组翻页并保留全查询合计', async () => {
  const list = Array.from({ length: 19 }, (_, i) => row(i, 1, '甲', 'P' + (i + 1)))
  list.push(row(20, 10, '小王', 'P20'), row(21, 15, '小王', 'P20'),
    row(22, 60, '小李', 'P20'), row(23, 0.00008, null, 'P21'))
  const summary = await loadWorkSummary(() => ({ list, totalSize: list.length }))
  const first = await renderTable(summary)
  const second = await renderTable(summary, 2)
  for (const html of [first, second]) {
    assert.deepEqual([...html.matchAll(/<th scope="col"[^>]*>([^<]+)<\/th>/g)].map(m => m[1]),
      ['日期', '产品编号', '报工人', '报工数量', '总数量'])
    assert.match(html, /报工记录数 <b>23<\/b>/)
    assert.match(html, /日期和产品分组数 <b>21<\/b>/)
    assert.match(html, /当前筛选总数量 <b>104\.00008<\/b>/)
  }
  assert.equal(first.match(/<tbody>/g).length, 20)
  assert.equal(first.match(/rowspan="2"/g).length, 3)
  assert.equal(first.match(/>85<\/td>/g).length, 1)
  assert.match(first, /小王<\/td><td class="qty">25<\/td>/)
  assert.match(first, /小李<\/td><td class="qty">60<\/td>/)
  assert.doesNotMatch(first, /P21/)
  assert.equal(second.match(/<tbody>/g).length, 1)
  assert.match(second, /P21<\/th><td>未填写<\/td><td class="qty">0\.00008<\/td>/)
  assert.doesNotMatch(second, /P20|小李|小王/)
})

test('英文和日文表格翻译列名与空值，保留产品编号和人名', async () => {
  const list = [row(1, 30, '小王', '零件-01'), row(2, 50, null, '零件-01')]
  const summary = await loadWorkSummary(() => ({ list, totalSize: 2 }))
  for (const [locale, dict] of [['en', en.biz], ['ja', ja.biz]]) {
    const html = await renderTable(summary, 1, locale)
    for (const label of ['日期', '产品编号', '报工人', '报工数量', '总数量', '未填写']) assert.ok(html.includes(dict[label]))
    assert.match(html, /零件-01<\/th><td>小王<\/td>/)
  }
})

test('同日报工按产品分组，保留前导零，同人多笔累加，不同人员共享组总量', async () => {
  const list = [
    row(1, '0.1'), row(2, 0.2, '甲 ', '001 ', '2026-12-08 16:00:00'),
    row(3, 1.2345, '乙'), row(4, 10, '甲', '1'), row(5, 3, '甲', '001', '2026-12-09'),
    row(6, null, null, null),
  ]
  const result = await loadWorkSummary(() => ({ list, totalSize: 6, sums: { 报工数量: 14.5345 } }))
  assert.equal(result.total, 14.5345)
  assert.equal(result.rows.length, 4)
  assert.equal(result.rows[0].date, '2026-12-09')
  const group = result.rows.find(g => g.product === '001' && g.date === '2026-12-08')
  assert.equal(group.total, 1.5345)
  assert.deepEqual(group.people, [{ name: '甲', qty: 0.3 }, { name: '乙', qty: 1.2345 }])
  assert.deepEqual(result.rows.find(g => !g.product).people, [{ name: '', qty: 0 }])
})

test('跨页按天汇总同产品各人的所有工单和工序，产品总量等于当天个人合计之和', async () => {
  const list = [
    { ...row(1, 100, '张三', 'A001', '2026-12-23 08:00:00'), 工单号: 'W1', 工序: '切割' },
    row(2, 150, '李四', 'A001', '2026-12-23'),
    row(3, 300, '张三', 'A002', '2026-12-23'),
    ...Array.from({ length: 997 }, (_, i) => row(i + 4, 1, '张三', 'A001', '2026-12-22')),
    { ...row(1001, 200, '张三', 'A001', '2026-12-23 23:59:59'), 工单号: 'W2', 工序: '组装' },
  ]
  const query = ({ pageNo, pageSize }) => ({
    list: list.slice((pageNo - 1) * pageSize, pageNo * pageSize),
    totalSize: list.length, sums: { 报工数量: 1747 },
  })
  const result = await loadWorkSummary(query)
  assert.deepEqual(result.rows.map(g => [g.date, g.product, g.total, g.people]), [
    ['2026-12-23', 'A001', 450, [{ name: '李四', qty: 150 }, { name: '张三', qty: 300 }]],
    ['2026-12-23', 'A002', 300, [{ name: '张三', qty: 300 }]],
    ['2026-12-22', 'A001', 997, [{ name: '张三', qty: 997 }]],
  ])
  assert.equal(result.total, 1747)
  await assert.rejects(loadWorkSummary(p => ({
    ...query(p), sums: { 报工数量: p.pageNo === 1 ? 1746 : 1747 },
  })), /total changed/)
})

test('从第一页开始跨页汇总，复用已查询条件及表头筛选，按未筛选总数校验服务端合计', async () => {
  const params = { panelCode: 'WO_REPORT_LIST', condition: { 开始日期: '2026-12-01' },
    keyword: '001', advFilters: [{ field: '工序', op: '=', value: '切炭' }], pageNo: 5, pageSize: 50 }
  const list = Array.from({ length: 1001 }, (_, i) => row(i, 1, i === 1 ? '乙' : '甲'))
  let calls = 0
  const result = await loadWorkSummary(p => {
    assert.deepEqual(p, { ...params, pageNo: ++calls, pageSize: 1000 })
    return { list: list.slice((calls - 1) * 1000, calls * 1000), totalSize: list.length, sums: { 报工数量: 1001 } }
  }, params, { 报工人: ['甲'], 产品编码: [] })
  assert.equal(calls, 2)
  assert.equal(result.count, 1000)
  assert.equal(result.rows[0].people[0].qty, 1000)
  assert.equal(result.total, 1000)
})

test('空查询返回空汇总，撤销后停止读取，缺行、重复、无效数量和合计不符时不展示误导性总数', async () => {
  const empty = () => ({ list: [], totalSize: 0 })
  assert.deepEqual(await loadWorkSummary(empty), { rows: [], total: 0, count: 0 })
  assert.equal(await loadWorkSummary(empty, {}, {}, () => true), null)
  await assert.rejects(loadWorkSummary(() => ({ list: [], totalSize: 1 })), /Incomplete/)
  await assert.rejects(loadWorkSummary(() => ({ list: [row(1, 1), row(1, 1)], totalSize: 2 })), /pagination/)
  await assert.rejects(loadWorkSummary(() => ({ list: [row(1, '异常')], totalSize: 1 })), /Invalid/)
  await assert.rejects(loadWorkSummary(() => ({
    list: [row(1, 1)], totalSize: 1, sums: { 报工数量: 2 },
  })), /total changed/)
})
