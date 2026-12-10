/**
 * panelxRefreshConfigNoReload.test.js —— 「标准库维护 / 字段编辑」改完**只刷新配置**，不许重拉列表
 *
 * 【用户报障·2026-12-10】「产品信息表填着填着，之前填的立项编号这种内容自己清空了。」
 * 测试账套实测复现（ego · 5173 · RD_PROD_INFO）：
 *   ① 填 `立项编号` + BOM 明细「尺寸规格」；
 *   ② 打开「⧉ 标准库维护」→「加入标准库」；
 *   ③ 两处同时变空，单号与页码不变（还是同一张单），**没有任何提示**。
 *
 * 【根因】`refresh-config` 落到 `onFieldEditRefresh()`，原实现 `cfgCache = null; await load()`：
 *   列表被整页重拉 ⇒ `list.value = res.list` 把"当前单"那一行换成服务端数据；而未保存的填写
 *   就长在这个行对象上（`cur = list[curIdx]`），于是表头 + 明细一起没了；重载末尾
 *   `markSavedSnapshot()` 又把基线重置成刚取回的数据 ⇒ 连「未保存」提示都不会弹。
 *
 * 【修法】这些动作只改"下拉候选 / 字段字段别名"，不碰单据数据 ⇒ 只重拉配置（`loadCrg()`）。
 *   `headerFields` / `sheetAllFields` 都是 cfgCache 派生的 computed，配置一换下拉候选照样立刻刷新。
 *
 * 守三件事：
 *   ① 函数体里不能再出现 `load()`（列表重拉）；
 *   ② 必须清 cfgCache 再调 `loadCrg()`（不清缓存 loadCrg 直接返回旧配置）；
 *   ③ 四处 `@refresh-config` 接线数量不变（本次只改行为，不改接线）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')

/** 去掉行注释 / 块注释：断言"函数体里有没有某调用"时，注释里提到的不算 */
function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
}

/** 取出某个函数（含参数）的函数体；找不到/未闭合直接失败 */
function fnBody(srcText, signature) {
  const at = srcText.indexOf(signature)
  assert.notEqual(at, -1, `找不到函数：${signature}`)
  const brace = srcText.indexOf('{', at)
  assert.notEqual(brace, -1, `${signature} 没有函数体`)
  let depth = 0
  for (let i = brace; i < srcText.length; i++) {
    if (srcText[i] === '{') depth++
    else if (srcText[i] === '}') {
      depth--
      if (depth === 0) return srcText.slice(brace, i + 1)
    }
  }
  throw new Error(`${signature} 的函数体未闭合`)
}

test('onFieldEditRefresh：只重拉配置（loadCrg），绝不重拉列表（load）', () => {
  const body = stripComments(fnBody(src, 'async function onFieldEditRefresh()'))
  assert.match(body, /cfgCache\.value = null/, '必须先清 cfgCache，否则 loadCrg 直接返回旧配置、下拉候选不刷新')
  assert.match(body, /loadCrg\(\)/, '必须重拉一次面板配置（下拉候选/字段别名靠它下发）')
  const noCfg = body.replace(/loadCrg\(/g, '')
  assert.ok(!/\bload\s*\(/.test(noCfg),
    'onFieldEditRefresh 里不许出现 load()：重拉列表会把当前单整行换成服务端数据，冲掉未保存的填写')
})

test('四处 @refresh-config 接线保持原样（本次只改行为，不改接线）', () => {
  const n = (src.match(/@refresh-config="onFieldEditRefresh"/g) || []).length
  assert.equal(n, 4,
    `期望 4 处（RecordSheetPanels / QcInspRecSheet / DataRecordSheet / QcInspReqSheet），实际 ${n}`)
})

test('回归锚点：列表行对象就是纸面的填写载体（cur = list[curIdx]）', () => {
  // 这条守的是"为什么重拉列表 = 丢填写"这个前提；哪天 cur 改成独立副本，本 bug 的修法要重新评估
  assert.match(src, /const cur = computed\(\(\) => \{[\s\S]{0,200}return l\[Math\.min\(curIdx\.value, l\.length - 1\)\]/,
    'cur 仍直接取列表行：重拉列表会连带冲掉未保存内容 —— 这正是本测试存在的理由')
})
