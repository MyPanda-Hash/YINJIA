/**
 * workOrderProgressQcBadge.test.js —— 看板「待品质检验」标识的回归钉子。
 *
 * 2026-11-24 第一轮:环下徽标要与页面其它状态标签同规格,但不许染色/加角标(检验不阻断流程)。
 * 2026-12-07 第二/三轮(用户口径「提示更加明细,首件检验和出货检验(功能)分开」→「太丑,
 *   标识和整体排版不符」)⇒ 定为:
 *   · **行内**:待品质检验并进既有那枚质检徽标(.wpb-qc,标签形态,11px/18px/radius10),
 *     有未审完的单时文案追加张数、可点、悬停浮层逐单列出;
 *   · **环下**:检验说明是**文字**(首件 · 功能),与「工序名/环/数量」同一套排版 ——
 *     不加圆角底色,不做成标签(上一版的小圆角标签就是"和整体排版不符"的来源)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ring = readFileSync(new URL('./WoProgressRing.vue', import.meta.url), 'utf8')
const board = readFileSync(new URL('./WorkOrderProgressBoard.vue', import.meta.url), 'utf8')
const chain = readFileSync(new URL('./WoProgressChain.vue', import.meta.url), 'utf8')

test('① 行内徽标仍是标签规格(11px / 18px / radius 10),与 .wpb-status 同规格', () => {
  const block = board.match(/\.wpb-qc \{[\s\S]*?\n\}/)
  assert.ok(block, '找不到 .wpb-qc 规则')
  const css = block[0]
  assert.match(css, /padding: 0 6px;/)
  assert.match(css, /border-radius: 10px;/)
  assert.match(css, /font-size: 11px;/)
  assert.match(css, /line-height: 18px;/)
})

test('② 环下检验说明是文字,不是小标签(不铺底色/不加圆角)', () => {
  const block = ring.match(/\.wpr-ins \{[\s\S]*?\n\}/)
  assert.ok(block, '找不到 .wpr-ins 规则')
  const css = block[0]
  assert.match(css, /font-size: 11px;/, '与环下数量同一档字号')
  assert.doesNotMatch(css, /border-radius:/, '不许再做成圆角标签(用户:和整体排版不符)')
  assert.doesNotMatch(css, /background:/, '不许铺底色')
  const wait = ring.match(/\.wpr-ins\.ins-wait \{[\s\S]*?\n\}/)
  assert.ok(wait, '找不到 .wpr-ins.ins-wait 规则')
  assert.match(wait[0], /color: #b88230;/, '待检用文字色区分,不铺底')
})

test('③ 不许给工序环染色/加角标(检验不阻断流程,也不该像报警)', () => {
  assert.doesNotMatch(ring, /is-waiting/, '不许再加「等品质」整环态')
  assert.doesNotMatch(ring, /wpr-flag/, '不许再加环角「!」角标')
  assert.doesNotMatch(ring, /\.wpr\.is-waiting \.wpr-ring \{[\s\S]*?box-shadow/, '不许加光圈')
})

/** 去掉注释后再查词:注释里写「明确不做 待开单」是在解释口径,不算违规文案 */
function stripComments(src) {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\*)/.test(line))
    .join('\n')
}

test('④ 不许自造状态词(待开单 / 去开单 / 去检验 …),缺单只在 title 里说「暂无检验单」', () => {
  for (const src of [ring, board, chain]) {
    const code = stripComments(src)
    for (const word of ['待开单', '去开单', '去检验', '应开检验单', '已打开检验面板']) {
      assert.ok(!code.includes(word), `代码/模板里出现了自造词「${word}」`)
    }
  }
  assert.ok(ring.includes("tt('暂无检验单')"), '缺单信息应留在悬停 title 里(沿用既有词条)')
})

test('⑤ 待品质检验入口只挂在既有质检徽标上(不再单独一枚「待品质检验」标签)', () => {
  assert.doesNotMatch(board, /wpb-qc-hint/, '独立提示标签已撤,明细进浮层')
  assert.match(board, /class="wpb-qc is-clickable"/, '有未审完的单时,既有质检徽标可点')
  assert.match(board, /pendingLines\(row\)\.length/, '按「没审完的检验单」判定是否可点')
  assert.match(board, /class="wpb-qc-pop-line"/, '浮层里逐单一行(可点开那一张)')
  assert.doesNotMatch(board, /is-urgent/, '不许给徽标加「紧急」实心态')
})
