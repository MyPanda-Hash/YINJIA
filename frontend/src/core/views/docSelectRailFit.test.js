/**
 * docSelectRailFit.test.js — 左栏「自动宽到把列全部显示完」的钉子(2026-12-02 第二轮用户口径)
 *
 * 用户原话:「我需要的是左边这个能够完全显示出来,而不是点展开按钮。需要下面滑动很麻烦」
 * ⇒ 左栏宽度必须由**表格真实内容宽**决定(而不是一个写死的上限),且内容一变就重算;
 *    横向滚动条是兜底,不该是常态 —— 它在列表最底部,想看被截掉的列得先滚到第 50 行。
 *
 * 守 4 件事(都是真踩过的):
 *   ① 上限不能写死 560(1155 宽窗口下 6~7 列自然宽常 500~700,一撞帽子就截断);
 *      改成随窗口宽度算(62%,夹在 360~1200),超宽屏也不会把右侧单据挤没;
 *   ② 栏宽要留出 `.dsr-grid` 纵向滚动条占的 4px,否则永远剩 3~5px 横向滚动量(+8 余量);
 *   ③ 内容变化要能触发重算:只等 rows.length 不够(翻页后行数一样、供应商名长短变了
 *      ⇒ 自然宽变了却不重算,表现为"栏宽停在旧值、列被截");
 *   ④ 展开态不参与拟合(大窗不受栏宽约束),卸载要把观察器/监听解掉。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const rail = readFileSync(new URL('./DocSelectRail.vue', import.meta.url), 'utf8')

test('栏宽上限随窗口走(不再写死 560)', () => {
  assert.ok(!/const MAX_W = 560/.test(rail), 'MAX_W 写死 560 已删除(1155 宽窗口下会把列截断)')
  assert.match(rail, /function maxAllowedW\(\)/, '要有 maxAllowedW() 计算上限')
  assert.match(rail, /window\.innerWidth \|\| 1280/, '上限要按 window.innerWidth 算')
  assert.match(rail, /vw \* 0\.62/, '上限 = 窗口宽 62%(太宽会把右侧单据挤没)')
  assert.match(rail, /Math\.max\(360, Math\.min\(1200,/, '上限要夹在 360~1200 之间')
  // 拖拽调宽也走同一个上限,避免拖出比上限还宽的栏
  const drag = rail.slice(rail.indexOf('function onDragMove'), rail.indexOf('function detachDrag'))
  assert.match(drag, /maxAllowedW\(\)/, '拖拽调宽要用同一个上限')
})

test('拟合宽 = 内容宽 + 8(纵向滚动条 4px + 取整)', () => {
  assert.match(rail, /Math\.min\(maxAllowedW\(\), Math\.max\(MIN_W, natural \+ 8\)\)/,
    '按「自然宽 +1」定栏宽会一直剩 3~5px 横向滚动量(纵向滚动条占 4px)')
})

test('内容一变就重拟合(MutationObserver),不只等 rows.length', () => {
  assert.match(rail, /new MutationObserver\(scheduleFit\)/, '要盯表格内容变化')
  assert.match(rail, /contentObs\.observe\(el, \{ childList: true, subtree: true, characterData: true \}\)/,
    '只盯 childList/subtree/characterData —— 盯 attributes 会被 fitOnce 自己的 style.width 触发成回环')
  const sched = rail.slice(rail.indexOf('function scheduleFit'), rail.indexOf('function watchContent'))
  assert.match(sched, /requestAnimationFrame/, '重算要合到一帧里(否则一次翻页触发几十次测量)')
  assert.match(rail, /watch\(\(\) => cols\.value\.map\(\(c\) => c\.label\)\.join\('\|'\)/, '列配置变了也要重拟合')
  assert.match(rail, /window\.addEventListener\('resize', onWinResize\)/, '窗口变宽/变窄,上限跟着变')
})

test('明细派生列的单格最大宽:只在小窗夹,大窗(展开)不夹', () => {
  assert.match(rail, /function cellStyle\(c\)/, '要有 cellStyle(c) 把 clampPx 变成 max-width')
  assert.match(rail, /c && c\.clampPx \? \{ maxWidth: c\.clampPx \+ 'px' \} : null/, 'clampPx → maxWidth')
  assert.match(rail, /:style="cellStyle\(c\)"/, '表头与单元格都要用 cellStyle')
  const expandedRule = rail.slice(rail.indexOf('.doc-select-rail.expanded .dsr-grid th'))
  assert.match(expandedRule, /max-width: none !important/, '展开大窗里必须顶掉夹宽(多物料要多看全)')
  // 夹宽带来的省略号只在有 max-width 时生效,不影响其它面板(/其它列)
  assert.match(rail, /text-overflow: ellipsis/, '被夹的格子要出省略号')
})

test('展开态不拟合、卸载要解绑', () => {
  const fit = rail.slice(rail.indexOf('function fitOnce'), rail.indexOf('const refit ='))
  assert.match(fit, /if \(expanded\.value\) return/, '展开态不受栏宽约束,量自然宽没意义')
  const un = rail.slice(rail.indexOf('onBeforeUnmount('), rail.indexOf('</script>'))
  assert.match(un, /contentObs\?\.disconnect\(\)/, '卸载要断开 MutationObserver')
  assert.match(un, /removeEventListener\('resize', onWinResize\)/, '卸载要摘掉 resize 监听')
})
