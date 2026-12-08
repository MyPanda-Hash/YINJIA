/**
 * emptyDetailGuard.test.js —— 「空明细不许保存」的两道闸(2026-12-05)
 *
 * 【用户口径】
 *   ① 前端:「勾选删除补一条『剩下 0 行不许提交』」;
 *   ② 后端:「把『已有有效明细、而本次载荷明细为空就拒绝保存』的护栏从 ASM_BOM/MIX_BOM
 *      推广到所有单据面板」。
 * 【为什么必须有】列表页「删除」= 勾选删除行,确认后前端**直接**发保存(不走 saveInlineDraft
 *   的「请至少添加一行明细」校验),载荷 detail.items=[];后端 upsertLineRows 的
 *   「缺席行=已删除」会把这行软删 ⇒ 单据变成"有表头没明细"的空单。
 *   生产实例:IJ-2026-11-0005(2026-12-02)、IJ-2026-12-0002(2026-12-03);
 *   取证与界面复现见 tools/archive/_qcinsp-empty-20261205/。
 *
 * 单测跑不了运行时,按仓库既有做法读源码钉住(同 specDraftOnDispatch.test.js)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const panelx = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')
const buttons = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/ButtonService.java', import.meta.url), 'utf8')
const en = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')

test('前端:勾选删除到 0 行时先拦下,不发明细为空的保存', () => {
  // \r?\n：Windows 工作区(core.autocrlf=true)检出为 CRLF，正则要兼容两种行尾
  const m = panelx.match(/const remain = items\.filter\(\(it\) => !delSel\.value\.includes\(it\)\)\r?\n([\s\S]{0,900}?)const head = \{ \.\.\.cur\.value \}/)
  assert.ok(m, '找不到勾选删除那段(remain → 组 head)')
  const seg = m[1]
  assert.match(seg, /if \(!singleDocMode\.value && !remain\.length\) \{/, '必须有"剩下 0 行"的判断')
  assert.match(seg, /请用「删除单据」/, '提示要指路到「删除单据」')
  assert.match(seg, /return\b/, '拦住后必须 return,不能继续发保存')
  // 判定必须在 callButton 之前:段内不许先出现保存调用
  assert.ok(!/engine\.callButton/.test(seg), '拦在发请求之前(中间不应已经发了 callButton)')
  // 档案面板(singleDoc)不受此限:它的"删除行"是档案维护,另一套口径
  assert.match(seg, /singleDocMode\.value/, '档案面板要走另一套(不受这条拦)')
})

test('前端:新增文案有译名,且走 tt()', () => {
  assert.match(panelx, /tt\('这是最后一行明细：删掉会让整张单据没有明细，如要作废整张单据请用「删除单据」'\)/)
  assert.match(en, /'这是最后一行明细：删掉会让整张单据没有明细，如要作废整张单据请用「删除单据」':/)
})

test('后端:空明细护栏不再按面板列名单,而是抽成方法给所有单据面板用', () => {
  assert.ok(!buttons.includes('BOM_LINE_GUARD_PANELS'), '旧的 BOM 名单必须撤掉(否则只有两张 BOM 面板生效)')
  assert.match(buttons, /private void ensureDetailNotEmptied\(PanelRegistry\.PanelDef def, List<Map<String, Object>> items, String no\)/)
  // saveDoc 里对它的调用(必须真的挂上,只写方法不调用等于没护栏)
  assert.equal((buttons.match(/ensureDetailNotEmptied\(def, items, no\);/g) || []).length, 1, 'saveDoc 里应恰好调用一次')
  // 判据:库里已有效行 + 本次载荷为空 ⇒ 抛错;并指向「删除单据」
  assert.match(buttons, /SELECT COUNT\(\*\) FROM \[" \+ def\.lineTable\(\) \+ "\] WHERE \[" \+ def\.groupCol\(\) \+ "\] = \?"/)
  assert.match(buttons, /明细为空，已拒绝保存：/)
  assert.match(buttons, /请用「删除单据」/)
})

test('后端:作废前要查到最下游(沿 ACTIVE 链路逐层展开,有活着的下游就拒绝)', () => {
  // voidDoc 里必须调用守卫,且在写 canceled='Y' 的 MERGE 之前
  const at = buttons.indexOf('private Map<String, Object> voidDoc(')
  assert.ok(at > 0, '找不到 voidDoc')
  const body = buttons.slice(at, at + 4000)
  const guard = body.indexOf('ensureNoLiveDownstream(def, no);')
  const merge = body.indexOf('canceled = \'Y\', cancel_by = ?')
  assert.ok(guard > 0, 'voidDoc 里必须调用 ensureNoLiveDownstream')
  assert.ok(merge > guard, '守卫要在置作废标记之前(先拦后写)')
  // 遍历:只认 ACTIVE 边,且带深度/节点上限
  assert.match(buttons, /private List<String> liveDownstream\(String panelCode, String no\)/)
  assert.match(buttons, /AND link_status = 'ACTIVE'/, '只沿 ACTIVE 链路查(已释放的不算)')
  assert.match(buttons, /DOWNSTREAM_GUARD_MAX_DEPTH/)
  assert.match(buttons, /DOWNSTREAM_GUARD_MAX_NODES/)
  // 已作废的下游不计入提示,但仍继续往下查
  assert.match(buttons, /!"已作废"\.equals\(status\)\) hits\.add/)
  assert.match(buttons, /queue\.add\(new String\[\]\{pc, tno, String\.valueOf\(depth \+ 1\)\}\)/)
  // 业务表查不到行 = 脏链,跳过(不误报)
  assert.match(buttons, /private boolean docRowExists\(String panelCode, String no\)/)
})
