import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { unwrapStrict } from '../panel-engine.js'
import { isRdEditPanel } from './productDraft.js'

// 在真实响应式 props 上跑附件格的选择、批量写入、删除和换单逻辑。只替换网络和对话框。
const source = readFileSync(new URL('./FileAttachCell.vue', import.meta.url), 'utf8')
const setup = parse(source).descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
const file = new File(['drawing'], 'drawing.pdf', { type: 'application/pdf' })
const headers = { 'X-Edit-Lease': 'sessionA', 'X-Edit-Revision': 7 }

function cell(panelCode, docNo = '') {
  const props = reactive({ panelCode, docNo, fieldKey: '附件1', canEdit: true })
  const writes = [], saved = [], emitted = [], created = [], errors = []
  const editor = {
    async ensureDoc(panel) { created.push(panel); return (props.docNo = 'new1') },
    headers: () => headers,
    saved: (...args) => saved.push(args),
  }
  const request = {
    get: async () => ({ data: [] }),
    async post(url, body, config) {
      writes.push({ url, body, config })
      const files = url.endsWith('/delete') ? [] : [{ id: 1, fileName: file.name }]
      return { code: 200, data: { files, names: files.map(f => f.fileName).join('、') } }
    },
  }
  const env = {
    computed, nextTick, ref, watch, unwrapStrict, isRdEditPanel, request,
    defineProps: () => props, defineEmits: () => (...args) => emitted.push(args),
    inject: (key) => key === 'rdEditAttachments' ? editor : null,
    tt: (s) => s, onBeforeUnmount: () => {}, ElMessageBox: { confirm: async () => {} },
    ElMessage: { success: () => {}, warning: () => {}, error: (msg) => errors.push(msg) },
  }
  const api = new Function(...Object.keys(env), setup + '\nreturn { pickFile, onFiles, removeFile, files }')(...Object.values(env))
  const choose = (...files) => api.onFiles({ target: { files } })
  return { props, writes, saved, emitted, created, errors, editor, request, choose, ...api }
}

for (const panel of ['RD_PROD_INFO', 'RD_APPROVAL']) {
  test(panel + ' 取消选择不建单，批量附件只建一张，上传和删除均带编辑凭据', async () => {
    const c = cell(panel)
    c.pickFile()
    await c.choose()
    assert.deepEqual(c.created, [])
    c.pickFile()
    await c.choose(file, file)
    assert.deepEqual(c.created, [panel])
    await c.removeFile(c.files.value[0])
    assert.deepEqual(c.writes.map(w => w.url), ['/attachment/upload', '/attachment/upload', '/attachment/delete'])
    for (const w of c.writes) assert.deepEqual(w.config.headers, headers)
    for (const w of c.writes.slice(0, 2)) assert.equal(w.body.get('docNo'), 'new1')
    assert.equal(c.saved.length, 3)
    assert.deepEqual(c.emitted.at(-1), ['update:modelValue', ''])
    assert.deepEqual(c.errors, [])
  })
}

test('只读、建单失败、选择过程中切单都不写入', async () => {
  const c = cell('RD_APPROVAL')
  c.props.canEdit = false
  await c.choose(file)
  await c.removeFile({ id: 1 })
  assert.deepEqual(c.created, [])
  c.props.canEdit = true
  c.editor.ensureDoc = async () => ''
  await c.choose(file)
  c.pickFile()
  c.props.docNo = 'another'
  await nextTick()
  await c.choose(file)
  assert.deepEqual(c.writes, [])
})

test('异步写入中换单，不把原单的文件名、后续文件或写入回调带到新单', async () => {
  const c = cell('RD_PROD_INFO', 'old')
  const inflight = c.choose(file, file)
  c.props.docNo = 'new'
  await inflight
  assert.equal(c.writes.length, 1)
  assert.equal(c.writes[0].body.get('docNo'), 'old')
  assert.deepEqual(c.saved, [])
  assert.deepEqual(c.emitted, [])
})

test('立项已审核补传可不带编辑凭据，服务端拒绝时停止批量上传', async () => {
  const c = cell('RD_APPROVAL', 'archived')
  c.editor.headers = () => ({})
  await c.choose(file)
  assert.deepEqual(c.created, [])
  assert.deepEqual(c.writes[0].config.headers, {})
  let calls = 0
  c.request.post = async () => { calls++; return { code: 409, message: 'expired' } }
  await c.choose(file, file)
  assert.equal(calls, 1)
  assert.equal(c.saved.length, 1)
  assert.match(c.errors[0], /expired/)
})

test('其他面板不触发研发新单与编辑凭据', async () => {
  const c = cell('PU_ORDER')
  await c.choose(file)
  assert.deepEqual(c.created, [])
  c.props.docNo = 'PO1'
  await nextTick()
  await c.choose(file)
  assert.equal(c.writes.length, 1)
  assert.equal(c.writes[0].config.headers, undefined)
})
