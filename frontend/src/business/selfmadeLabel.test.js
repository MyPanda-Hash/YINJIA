/**
 * selfmadeLabel.test.js — 自制料「标识卡」的卡面口径单测(2026-12-10)
 *
 * 用户口径(原话):
 *   「当前自制物料的二维码得一个标识卡，实现物料编码：，物料批次：，物料重量：，
 *     还有二维码在旁边」
 *
 * 钉住四件事:
 *  ① 卡面三行 = 物料编码 / 物料批次 / 物料重量(顺序固定,值与录入页字段的映射固定);
 *  ② 物料重量 = 整单总数量,空着就留空(没填过不能印成 0);
 *  ③ 二维码内容仍是 `材料名#主批次#总数量`(2026-12-09 口径,不被卡面改动带跑);
 *  ④ 打印 HTML:一卡一页(分页只加在还有下一张时)、二维码在右侧与三行并排、转义、盒高按毫米写死;
 *  ⑤ 2026-12-11 追加:物料重量行带单位 `kg`,但**数据层与二维码仍纯数字**(扫码解析靠纯数字)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LABEL_ROW_KEYS, LABEL_SIZE, LABEL_TITLE, LABEL_WEIGHT_UNIT, labelRows, selfmadeLabelHtml,
  selfmadeLabelOf, weightWithUnit,
} from './selfmadeLabel.js'

test('卡面三行:物料编码 / 物料批次 / 物料重量(顺序 = 用户口径)', () => {
  assert.deepEqual([...LABEL_ROW_KEYS], ['物料编码', '物料批次', '物料重量'])
  assert.equal(LABEL_TITLE, '自制料标识卡')
})

test('字段映射:物料编码←材料名、物料批次←主批次、物料重量←总数量;二维码口径不变', () => {
  const l = selfmadeLabelOf({ 材料名: ' BK1-D/10 ', 主批次: ' 261025 ', 总数量: 12.5 })
  assert.equal(l.物料编码, 'BK1-D/10')
  assert.equal(l.物料批次, '261025')
  assert.equal(l.物料重量, '12.5', '物料重量 = 整单总数量,按 4 位小数去尾零')
  assert.equal(l.二维码内容, 'BK1-D/10#261025#12.5', '二维码仍是 材料名#主批次#总数量')
  // 已经映射好的卡面键也收(补打/单测用)
  const l2 = selfmadeLabelOf({ 物料编码: 'Y-S-Z', 物料批次: '261204', 物料重量: '90.0000' })
  assert.equal(l2.物料编码, 'Y-S-Z')
  assert.equal(l2.物料重量, '90')
  assert.equal(l2.二维码内容, 'Y-S-Z#261204#90')
})

test('物料重量:没填过的子批次不印成 0;编码/批次没填全就不出码', () => {
  const l = selfmadeLabelOf({ 材料名: 'A', 主批次: 'B', 总数量: '' })
  assert.equal(l.物料重量, '', '空总量不许印成 0(现场会以为称过)')
  assert.equal(selfmadeLabelOf({ 材料名: 'A', 总数量: 3 }).二维码内容, '', '缺主批次 → 不出半截码')
  assert.equal(selfmadeLabelOf({ 主批次: 'B', 总数量: 3 }).二维码内容, '', '缺材料名 → 不出半截码')
  assert.equal(selfmadeLabelOf(null).物料编码, '')
  // 显式给了 物料重量 就优先用它(不再看 总数量)
  assert.equal(selfmadeLabelOf({ 材料名: 'A', 主批次: 'B', 物料重量: 5, 总数量: 99 }).物料重量, '5')
})

test('卡面三行:值空也保留这一行(少一行现场就不知道那格填什么)', () => {
  const rows = labelRows({ 物料编码: 'A', 物料批次: '', 物料重量: '1' })
  assert.deepEqual(rows, [['物料编码', 'A'], ['物料批次', ''], ['物料重量', '1 kg']])
})

// 2026-12-11 用户口径:「在这个物料重量这里增加对应的单位kg」
test('物料重量带单位 kg:值 + 单位、空值不留单位、手带单位不重复补、二维码仍纯数字', () => {
  assert.equal(LABEL_WEIGHT_UNIT, 'kg')
  assert.equal(weightWithUnit('175'), '175 kg')
  assert.equal(weightWithUnit(12.5), '12.5 kg')
  assert.equal(weightWithUnit(''), '', '空重量不许只剩一个 kg')
  assert.equal(weightWithUnit(null), '')
  assert.equal(weightWithUnit('90kg'), '90kg', '已经带单位就不重复补(不做成 90kg kg)')
  assert.equal(weightWithUnit('90 公斤'), '90 公斤')
  // 三行里只有物料重量带单位,编码/批次不许被污染
  const rows = labelRows(selfmadeLabelOf({ 材料名: 'A', 主批次: 'B', 总数量: 175 }))
  assert.deepEqual(rows, [['物料编码', 'A'], ['物料批次', 'B'], ['物料重量', '175 kg']])
  // 🔴 二维码内容不许带上单位:仓库扫码按段解析第三段,`Number('175 kg') = NaN` 会扫不动
  const l = selfmadeLabelOf({ 材料名: 'A', 主批次: 'B', 总数量: 175 })
  assert.equal(l.物料重量, '175', '卡面数据层仍是纯数字')
  assert.equal(l.二维码内容, 'A#B#175')
})

test('打印 HTML:物料重量行印出 175 kg(与预览同一份 labelRows)', () => {
  const html = selfmadeLabelHtml([selfmadeLabelOf({ 材料名: 'A', 主批次: 'B', 总数量: 175 })])
  assert.match(html, /物料重量：<\/span><span class="v">175 kg<\/span>/, '第三行 = 175 kg')
  assert.equal((html.match(/<\/span><span class="v">/g) || []).length, 3, '一张卡仍是三行')
})

test('打印 HTML:三行 + 二维码在右下 + 转义 + 盒高毫米写死', () => {
  const html = selfmadeLabelHtml([
    selfmadeLabelOf({ 材料名: 'CB<1>', 主批次: 'B&1', 总数量: 12.5, 二维码图: 'data:image/png;base64,AA' }),
  ])
  // 2026-12-10 第二轮用户口径：「这个标识卡也要为 75*100」= 宽 75 × 长 100（走纸方向），竖版
  assert.match(html, /@page\{size:75mm 100mm/, '纸型 75×100mm（宽×长）')
  assert.equal(LABEL_SIZE.w, 75)
  assert.equal(LABEL_SIZE.h, 100)
  // 三行齐、白值空也印出标签
  for (const k of ['物料编码', '物料批次', '物料重量']) assert.ok(html.includes(k + '：'), `缺这一行:${k}`)
  assert.ok(html.indexOf('物料编码') < html.indexOf('物料批次'), '顺序固定')
  assert.ok(html.indexOf('物料批次') < html.indexOf('物料重量'), '顺序固定')
  // 75mm 宽排不下"三行 + 旁边二维码"⇒ 三行在上、二维码在右下
  assert.match(html, /\.lbl\{[^}]*display:flex/, '卡盒用 flex 排上下两段')
  assert.match(html, /\.lbl\{[^}]*flex-direction:column/, '纵向：三行在上、二维码在下')
  assert.match(html, /\.qr\{align-self:flex-end/, '二维码贴右下')
  assert.match(html, /<img src="data:image\/png;base64,AA"/, '有码图就贴')
  // 空白值仍带虚线占位(没给码图时)
  assert.match(selfmadeLabelHtml([selfmadeLabelOf({ 材料名: 'A', 主批次: 'B', 总数量: 1 })]), /class="none"/)
  // 转义
  assert.match(html, /CB&lt;1&gt;/, '编码里的尖括号要转义')
  assert.match(html, /B&amp;1/, '批次里的 & 要转义')
  // 2026-12-08「偶数页空页」三条硬约定
  assert.match(html, /\.lbl:not\(:last-child\)\{break-after:page/, '只在还有下一张时分页')
  assert.ok(!/\.lbl\{[^}]*break-after:\s*always/.test(html), '分页不许无条件加在每张上')
  assert.match(html, /\.lbl\{[^}]*height:99\.6mm/, '盒高按毫米写死，且比纸矮 0.4mm（亚像素分页）')
  assert.ok(!/\.lbl\{[^}]*height:100%/.test(html), '不许用 height:100%')
  assert.match(html, /\.lbl\{[^}]*max-height:99\.6mm/, 'max-height 兜底')
  assert.match(html, /break-inside:avoid/, '一张卡不许被劈成两页')
  assert.match(html, /\*\s*\{box-sizing:border-box\}/, 'border-box 让边框/内边距算在纸高里面')
})

test('多张卡:一张一页,最后一张多一个 is-last(分页判据钩子)', () => {
  const html = selfmadeLabelHtml([
    selfmadeLabelOf({ 材料名: 'A', 主批次: 'B', 总数量: 1 }),
    selfmadeLabelOf({ 材料名: 'C', 主批次: 'D', 总数量: 2 }),
  ])
  assert.equal((html.match(/class="lbl"/g) || []).length, 1, '第一张无后缀')
  assert.equal((html.match(/class="lbl is-last"/g) || []).length, 1, '最后一张带 is-last')
  assert.match(selfmadeLabelHtml([]), /class="lbl"/, '空数组也要给一个空卡壳')
})
