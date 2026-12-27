/**
 * mobileViewImports.test.js — 手机扫码各页面的「用到的纯函数必须有来源」护栏(2026-12-11)
 *
 * <p>为什么要有这条:2026-12-11 上线的「生产领料列表 · 混料进度」在渲染混料卡片时调了 `fmtQty(`,
 * 而那个文件**只 import 了 `locateQueryOf`** ⇒ 一渲染混料卡片就
 * `ReferenceError: fmtQty is not defined`,Vue 渲染中断 ⇒ **整页只剩外壳**
 * (现场报障:「手机端点已完成变成空白页」)。构建工具**不做未定义标识符检查**,
 * `npm run build` 照样成功 —— 只有真的渲染到那一行才会炸。
 *
 * ⇒ 这里对手机扫码的页面做静态扫描:凡是模板/脚本里以「名字(」形式调用的已知纯函数,
 * 必须在该文件里**被 import** 或**本地定义**(`function x(` / `const x =`)。新增页面时把文件名加进来即可。
 *
 * 运行:`cd frontend && npm test`
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const viewsDir = join(here, '..', 'views', 'mobile')

/** 手机扫码这一族的页面(新增页面加这里) */
const FILES = [
  'FinishBin.vue',
  'MobilePickCreate.vue',
  'PickRequestLimit.vue',
  'MobilePickList.vue',
  'MobilePickDoc.vue',
  'MobileOtherPickCreate.vue',
  'OtherPickRequest.vue',
  'MobileMixDoc.vue',
  'MobileMixQuery.vue',
  'SubstitutionInfo.vue',
  'SubstitutionTargets.vue',
  'MobileReturnList.vue',
  'MobileReturnDoc.vue',
  'MobileReceipt.vue',
]

/**
 * 需要「有来源」的函数名。
 * ⚠ 只登记**跨模块导入的纯函数**(i18n / business/*),页面内自己起的局部函数不在名单里
 * (局部函数由 `function x(` 判据自动放行,不需要逐个登记)。
 */
const HELPERS = [
  'tt',
  'finishRequestId', 'scanOnce', 'hasNativeScan', 'canDo', 'unwrapStrict', 'errMsg',
  'fmtQty',
  'round4',
  'locateQueryOf',
  'parseWorkOrderCode',
  'parseMaterialCode',
  'pickProgress',
  'makeBatchRows',
  'allocateScannedFirst',
  'reallocate',
  'isNonFifo',
  'toSheetRows',
  'recalcNeed',
  'sheetTotals',
  'canGenerate',
  'buildGeneratePayload',
  'checkAllRows',
  'bomChangedText',
  'toRows',
  'toReturnRows',
  'substitutionScan',
  'substitutionError',
  'issueDraftPayload',
  'applyReturn',
  'clearReturnQty',
  'returnProgress',
  'focusScanNow', 'addMaterial', 'changeRequest', 'createRequest', 'requestDraft', 'requestMaterialCode', 'validQuantity',
]

/** 该名字在文件里有没有出处:import 块里出现 / `function x(` / `const x =` */
function hasSource(src, name) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // ① 具名 import(单行或多行):`import { a, b } from` / `import { a,\n  b } from`
  const importRx = new RegExp(`import\\s*\\{[^}]*\\b${esc}\\b[^}]*\\}`, 'm')
  if (importRx.test(src)) return true
  // ② 本地定义
  if (new RegExp(`\\bfunction\\s+${esc}\\s*\\(`).test(src)) return true
  if (new RegExp(`\\bconst\\s+${esc}\\s*=`).test(src)) return true
  return false
}

test('手机扫码各页面:用到的纯函数都 import 或本地定义(防 ReferenceError 空白页)', () => {
  const problems = []
  for (const f of FILES) {
    const src = readFileSync(join(viewsDir, f), 'utf8')
    for (const h of HELPERS) {
      // 以「名字(」形式被调用才算用到(避免把注释/文案里的同名字串算进来)
      const used = new RegExp(`(?<![\\w.$])${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\(`).test(src)
      if (!used) continue
      if (!hasSource(src, h)) problems.push(`${f} 用了 ${h}() 但既没 import 也没本地定义`)
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'))
})

test('MobilePickList 的混料进度:必须真的 import fmtQty(2026-12-11 空白页回归)', () => {
  const src = readFileSync(join(viewsDir, 'MobilePickList.vue'), 'utf8')
  assert.match(src, /progText\s*\(/, '混料进度函数 progText 存在')
  assert.match(src, /import\s*\{[^}]*\bfmtQty\b[^}]*\}\s*from\s*'@\/business\/mobilePick'/, 'fmtQty 必须从 business/mobilePick 导入')
})
