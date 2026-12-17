/**
 * menuCard.test.js —— 左侧导航悬停浮层「列怎么分」的钉子(2026-11-30)
 *
 * 【用户口径】「为什么我在这个一级菜单中查看没有分离?」——截图里 样品检验 的浮层把
 *   检验委托单 / 样品管理 / 送样登记表 / 样品检验汇总表 四个菜单平铺在一起,
 *   新增的「样品管理」分组在浮层里**看不出层级**。
 *
 * 【根因】旧 cardColumns 只看**第一个子节点**:样品检验首项是叶子 ⇒ 走"全叶子"分支,
 *   把 样品管理 的两个面板并进同一列,分组名被"穿"掉。
 *
 * 【钉住四种形态】纯分组 / 纯叶子 / **混排(叶 + 分组)** / 研发管理特例 —— 混排必须分组分列。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { flattenCardItems, leafGroupColumns, cardColumnsFor } from './menuCard.js'

const leaf = (code, title) => ({ code, title, path: '/x/' + code })

// 2026-11-30 后的样品检验:检验委托单(叶子) + 样品管理(分组)
const qcSample = {
  code: 'qcSample', title: '样品检验', children: [
    leaf('qcInspCommission', '检验委托单'),
    {
      code: 'qcSampleMgmt', title: '样品管理', children: [
        leaf('qcSampleReg', '送样登记表'),
        leaf('qcInspSummary', '样品检验汇总表'),
      ],
    },
  ],
}

test('① 混排(叶子 + 分组)⇒ 分组必须自成一列,不许和直属叶子平铺(用户报障的那条)', () => {
  const cols = cardColumnsFor(qcSample)
  assert.equal(cols.length, 2, '样品检验 = 直属叶子一列 + 样品管理一列')
  assert.equal(cols[0].title, '样品检验')
  assert.deepEqual(cols[0].items.map((i) => i.title), ['检验委托单'])
  assert.equal(cols[1].title, '样品管理')
  assert.deepEqual(cols[1].items.map((i) => i.title), ['送样登记表', '样品检验汇总表'])
  // 分组里的面板不得出现在父列里(旧 bug 的判据)
  assert.ok(!cols[0].items.some((i) => i.title === '样品管理'), '分组名不能当菜单项平铺')
  assert.ok(!cols[0].items.some((i) => i.code === 'qcSampleReg'), '分组内的面板不得并进父列')
})

test('② 纯分组(智能供应链式)⇒ 每个二级分组各成一列', () => {
  const scm = {
    code: 'scm', title: '智能供应链', children: [
      { code: 'sales', title: '销售管理', children: [leaf('so', '销售订单'), leaf('soD', '销售订单明细表')] },
      { code: 'purchase', title: '采购管理', children: [leaf('po', '采购订单')] },
    ],
  }
  const cols = cardColumnsFor(scm)
  assert.deepEqual(cols.map((c) => c.title), ['销售管理', '采购管理'])
  assert.deepEqual(cols[0].items.map((i) => i.title), ['销售订单', '销售订单明细表'])
})

test('③ 纯叶子(手机扫码式)⇒ 合并成一列竖排,标题取一级模块名', () => {
  const mobile = { code: 'mobile', title: '手机扫码', children: [leaf('m1', '生产扫码登记'), leaf('m2', '实验室记录手机登记')] }
  const cols = cardColumnsFor(mobile)
  assert.equal(cols.length, 1)
  assert.equal(cols[0].title, '手机扫码')
  assert.deepEqual(cols[0].items.map((i) => i.title), ['生产扫码登记', '实验室记录手机登记'])
})

test('④ 研发管理特例:纯分组层穿透,不产生空的父列', () => {
  const rd = {
    code: 'rd', title: '研发管理', children: [
      { code: 'g1', title: '项目管理', children: [leaf('a', '立项申请')] },
      { code: 'g2', title: '产品文件', children: [leaf('b', '产品信息表')] },
    ],
  }
  const cols = cardColumnsFor(rd)
  assert.deepEqual(cols.map((c) => c.title), ['项目管理', '产品文件'])
})

test('⑤ flattenCardItems:纯分组层不占行,带 path 的父才加深度;无子项的模块自成一项', () => {
  const items = flattenCardItems([{ code: 'g', title: '空分组', children: [leaf('x', 'X'), leaf('y', 'Y')] }])
  assert.deepEqual(items.map((i) => [i.code, i.depth]), [['x', 0], ['y', 0]])
  const nested = flattenCardItems([{ code: 'p', title: 'P', path: '/p', children: [leaf('c', 'C')] }])
  assert.deepEqual(nested.map((i) => [i.code, i.depth]), [['p', 0], ['c', 1]])
  assert.deepEqual(cardColumnsFor({ code: 'solo', title: '独立', path: '/solo' }), [{ title: '独立', items: [{ code: 'solo', title: '独立', path: '/solo' }] }])
  assert.deepEqual(cardColumnsFor(null), [])
})

test('⑥ 渲染层真的用了纯函数:LeftNav 的 cardColumns 走 cardColumnsFor(只改函数 = 白改)', () => {
  const src = readFileSync(new URL('../layout/LeftNav.vue', import.meta.url), 'utf8')
  assert.match(src, /import \{ cardColumnsFor \} from '@\/business\/menuCard'/)
  assert.match(src, /const cardColumns = computed\(\(\) => cardColumnsFor\(cardModule\.value\)\)/)
  assert.ok(!/function flattenCardItems/.test(src), '旧的本地实现应已删除(禁止平行实现)')
  // leafGroupColumns 仍被本模块使用(纯分组分支)
  assert.deepEqual(leafGroupColumns(qcSample).map((c) => c.title), ['样品检验', '样品管理'])
})

test('⑦ 浮层分组随可用宽度换行，长标题与入口名称完整显示', () => {
  const src = readFileSync(new URL('../layout/LeftNav.vue', import.meta.url), 'utf8')
  const rules = src.match(/^\.card-(?:body|group|group-title|item|item span)\s*\{[^}]*\}/gm)
  assert.equal(rules?.length, 5, '应精确定位桌面浮层与名称的样式')
  const css = rules.join('\n')
  assert.match(css, /grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(/)
  assert.match(css, /overflow-wrap:\s*anywhere/)
  assert.doesNotMatch(css, /white-space:\s*nowrap|text-overflow:\s*ellipsis|overflow:\s*hidden/)
})
