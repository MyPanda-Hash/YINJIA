import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'
import { loadWorkSummary, reportTimeline, stackReportBars } from './workReportSummary.js'

const row = (id, qty, name = '甲', code = '001', date = '2026-12-08') =>
  ({ id, 单据日期: date, 产品编码: code, 报工人: name, 报工数量: qty })

const source = file => readFileSync(new URL(file, import.meta.url), 'utf8')
test('报工汇总界面词条均有英语和日语译名', () => {
  const vue = source('./WorkReportSummary.vue') + source('./WorkReportChart.vue')
  const labels = new Set([...vue.matchAll(/tt\('([^']+)'\)/g)].map(m => m[1]))
  for (const name of ['报工汇总', '日期', '产品编号', '报工人', '报工数量', '总数量']) assert.ok(labels.has(name))
  for (const label of labels) {
    assert.ok(en.biz[label] && en.biz[label] !== label, label)
    assert.ok(ja.biz[label] && ja.biz[label] !== label, label)
  }
})

test('按单据日期排序，每日合计包含同日全部产品，小数精度与服务端一致', async () => {
  const list = [
    row(1, 0.00004), row(2, 0.00004), row(3, 0.1, '乙', '002'),
    row(4, 0.2, '甲', '002', '2026-12-09'),
  ]
  const summary = await loadWorkSummary(() => ({ list, totalSize: 4, sums: { 报工数量: 0.30008 } }))
  const { days, groups, colors } = reportTimeline(summary.rows)
  assert.deepEqual(days, [
    { date: '2026-12-08', start: 0, total: 0.10008 },
    { date: '2026-12-09', start: 2, total: 0.2 },
  ])
  assert.deepEqual(groups.map(g => [g.dayIndex, g.product, g.total]), [
    [0, '001', 0.00008], [0, '002', 0.1], [1, '002', 0.2],
  ])
  assert.equal(colors.size, 2)
  assert.notEqual(colors.get('甲'), colors.get('乙'))
})

test('每根柱按人分段，独立显示组总数，负值在零线以下，零数量可绘制', () => {
  const group = (...values) => ({ people: values.map((qty, i) => ({ name: String(i), qty })) })
  const { bars, ticks } = stackReportBars([group(30, 20), group(10, -10, -30)])
  const zero = ticks.find(t => t.value === 0).bottom
  const [first, second] = bars[0].parts
  assert.equal(first.bottom, zero)
  assert.equal(first.height / second.height, 1.5)
  assert.equal(second.bottom, first.bottom + first.height)
  assert.equal(bars[0].top, second.bottom + second.height)
  assert.equal(bars[1].parts[1].bottom + bars[1].parts[1].height, zero)
  assert.equal(bars[1].parts[2].bottom, 0)
  for (const qty of [0, -1, 0.000001]) {
    const { bars, ticks } = stackReportBars([group(qty)])
    assert.ok(ticks.length > 1 && ticks.every(t => Number.isFinite(t.bottom)))
    assert.ok(bars[0].parts[0].height >= 0 && bars[0].parts[0].height <= 100)
  }
})

test('渲染真实图表，首屏常显选中组和每位报工人的数值，跨日期和产品均能切换', async () => {
  const { descriptor } = parse(source('./WorkReportChart.vue'))
  const code = compileScript(descriptor, { id: 'work-chart', inlineTemplate: true }).content
    .replaceAll(/from ['"]vue['"]/g, 'from ' + JSON.stringify(import.meta.resolve('vue')))
    .replace("import { tt } from '@/i18n'", 'const tt = key => key')
    .replace("'./workReportSummary.js'", JSON.stringify(import.meta.resolve('./workReportSummary.js')))
  const { default: chart } = await import('data:text/javascript,' + encodeURIComponent(code))
  const list = Array.from({ length: 9 }, (_, i) => row(i, 10, '早班', 'A' + i))
  list.push(row(10, 20, '小王', '001', '2026-12-09'), row(11, 65, '小李', '001', '2026-12-09'))
  const summary = await loadWorkSummary(() => ({ list, totalSize: list.length }))
  // 复用真实模板编译出来的交互函数，在同一个组件实例切换后再次渲染。
  async function renderAfter(...steps) {
    return renderToString(createSSRApp({
      ...chart,
      setup(...args) {
        const render = chart.setup(...args)
        return (...inputs) => {
          for (const step of steps) {
            const nodes = []
            function visit(node) {
              if (node?.props) nodes.push(node)
              if (Array.isArray(node?.children)) node.children.forEach(visit)
            }
            visit(render(...inputs))
            step(nodes)
          }
          return render(...inputs)
        }
      },
    }, { summary }))
  }
  const html = await renderAfter()
  const detail = html.slice(html.indexOf('class="readout"'), html.indexOf('class="chart-heading"'))
  for (const value of ['2026-12-09', '001', '小王', '20', '小李', '65', '85']) assert.ok(detail.includes(value))
  assert.equal(html.match(/class="column"/g).length, 8)
  assert.equal(html.match(/class="segment"/g).length, 9)
  assert.ok(html.includes('175') && !html.includes('<table'))
  const chooseDate = nodes => nodes.find(n => n.type === 'select').props.onChange({ target: { value: '0' } })
  const secondColumn = nodes => nodes.filter(n => n.props.class === 'column')[1].props.onClick()
  const nextPage = nodes => nodes.find(n => n.props['aria-label'] === '下一页').props.onClick()
  assert.match(await renderAfter(chooseDate), /产品编号<\/span><b>A0<\/b>/)
  assert.match(await renderAfter(chooseDate, secondColumn), /产品编号<\/span><b>A1<\/b>/)
  assert.match(await renderAfter(chooseDate, nextPage), /产品编号<\/span><b>001<\/b>/)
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
