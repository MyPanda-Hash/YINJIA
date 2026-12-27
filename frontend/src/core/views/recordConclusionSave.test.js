import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computed, nextTick, ref } from 'vue'
import { docNoOf, fetchPreviewTarget } from '../panel/docFocus.js'
import { isRdEditPanel } from './productDraft.js'
import { draftError, followSavedNumber, stripBlankSampleRows } from './sampleDraft.js'
import { recordSheetConfigs } from './recordSheetConfigs.js'

// 跑纸面保存、取数及替换原行的真实函数。模拟列表里还有相似单号，当前筛选已不再匹配原单。
const view = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')
const parts = ['currentFormData', 'refreshRdPaper', 'saveInlineDraft'].map(name => {
  const start = view.indexOf((name === 'currentFormData' ? '' : 'async ') + 'function ' + name + '(')
  assert.ok(start >= 0, name)
  return view.slice(start, view.indexOf('\n}', start) + 2)
})
const answer = '试样 1\n达到要求，试样 2 待复核。'
const no = 'FE-2026-12-0004'
function paper(code = 'RD_FILTER_EFF', key = '数据结论', value = answer) {
  const list = ref([{ 编号: no, 单据状态: '草稿', [key]: value, detail: { items: [{ 自定义列: '5.6' }] } }])
  const curIdx = ref(0)
  const cur = computed(() => list.value[curIdx.value])
  const warnings = [], alerts = [], ok = [], saved = []
  const engine = {
    async callButton(input) {
      saved.push(input)
      return { 编号: no, 单据状态: input.buttonName === '保存为草稿' ? '草稿' : '审批中' }
    },
    async queryFormDataList(query) {
      assert.equal(query.panelCode, code)
      assert.deepEqual(query.condition, { _exactDocNo: no, _docNo: no })
      const payload = saved.at(-1)
      const other = { 编号: no + '1', [key]: '另一张单' }
      const row = { ...payload.formData, 单据状态: payload.buttonName === '保存' ? '审批中' : '草稿' }
      if (!value) delete row[key]
      return { list: [other, row] }
    },
    errMsg: e => e.message,
  }
  const env = {
    cur, curIdx, list, engine, nextTick, panelCode: ref(code), recordSheetConfigs, fetchPreviewTarget,
    docNoOf, draftError, followSavedNumber, stripBlankSampleRows, isRdEditPanel,
    inlineDirtyFlag: ref(true), freshAdded: ref(true), freshAddedNo: ref(no), draftEditable: ref(true),
    changeSignoffFillOpen: ref(false), singleDocMode: ref(false), inlineSaving: ref(false), localPaper: ref(false),
    validateArchiveUniqueKeys: () => '', validateInlineDraft: () => '', cfgCache: ref({}), condition: { 测试主题: '旧主题' },
    rdEdit: { headers: () => ({}) }, tt: s => s, clearFreshDraft: () => {}, markSavedSnapshot: () => {},
    stripBlankAutoRows: detail => detail, archiveSaveParam: () => ({}),
    focusMissingField: () => {}, missingKeyFromMessage: () => '', patrolPanel: 'other',
    ElMessage: { warning: m => warnings.push(m), error: m => alerts.push(m), success: m => ok.push(m) },
  }
  const save = new Function(...Object.keys(env), parts.join('\n') + '\nreturn saveInlineDraft')(...Object.values(env))
  return { ...env, save, warnings, alerts, ok, saved }
}

for (const [code, key] of [['RD_FILTER_EFF', '数据结论'], ['RD_ANTIBACT', '数据结论'],
  ['RD_RO_PROTECT', '测试结论'], ['RD_SOAK', '实验结论']]) {
  test(code + ' 保存为草稿及送审后按单号原位核对结论，保留多行文本和自定义列', async () => {
    const p = paper(code, key)
    const current = p.cur.value
    for (const button of ['保存为草稿', '保存']) {
      assert.equal(await p.save(button, { skipValidation: button === '保存为草稿' }), true, p.alerts.join())
      assert.equal(p.cur.value, current)
      assert.equal(current.单据状态, button === '保存' ? '审批中' : '草稿')
      assert.equal(p.saved.at(-1).formData[key], answer)
      assert.equal(current[key], answer)
      assert.equal(current.detail.items[0].自定义列, '5.6')
      assert.equal(p.inlineDirtyFlag.value, false)
    }
    assert.deepEqual(p.warnings, [])
  })
}
test('明确清空结论与服务端省略的空字段等价', async () => {
  const p = paper('RD_FILTER_EFF', '数据结论', '')
  assert.equal(await p.save('保存'), true)
  assert.equal(p.cur.value.数据结论, '')
})
test('回读只返回相似编号、遗漏非空结论或返回旧结论时，保留输入和未保存提醒', async () => {
  for (const row of [{ 编号: no + '1' }, { 编号: no }, { 编号: no, 数据结论: '旧结论' }]) {
    const p = paper()
    p.engine.queryFormDataList = async () => ({ list: [row] })
    assert.equal(await p.save('保存为草稿'), false)
    assert.equal(p.cur.value.数据结论, answer)
    assert.equal(p.inlineDirtyFlag.value, true)
    assert.equal(p.freshAdded.value, false)
    assert.equal(p.ok.length, 0)
    assert.equal(p.warnings.length, 1)
  }
})
test('等待回读时新输入的结论不能被旧应答覆盖，切单后也不能误写另一张', async () => {
  for (const switched of [false, true]) {
    const p = paper()
    const query = p.engine.queryFormDataList
    p.engine.queryFormDataList = async input => {
      if (switched) p.list.value = [{ 编号: 'FE-NEW', 数据结论: '新内容' }]
      else p.cur.value.数据结论 = '新内容'
      return query(input)
    }
    assert.equal(await p.save('保存为草稿'), false)
    assert.equal(p.cur.value.数据结论, '新内容')
    assert.equal(p.ok.length, 0)
  }
})
