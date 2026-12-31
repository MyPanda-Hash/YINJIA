import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reactive } from 'vue'
import { installAppContext } from '../../core/panel-runtime.js'
import { useLabelPaper } from '../../core/ui/useLabelPaper.js'
import { useSelfmadePaper } from './useSelfmadePaper.js'

test('自制料弹窗和打印版式不依赖其他标签的纸型、选项或分页样式', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const dialog = read('./SelfmadeLabelDialog.vue')
  assert.match(dialog, /const paper = useSelfmadePaper\(\)/)
  for (const source of [dialog, read('../../business/selfmadeLabel.js'), read('../../business/selfmadeLabelPrint.js')]) {
    assert.doesNotMatch(source, /useLabelPaper|LabelPaperSelect|\/labelPaper\b|materialLabelPdf/)
  }
})

function setup(t, storage, account) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  })
  const user = reactive({ account, userInfo: { factory: 'site-a' } })
  installAppContext({ user })
  return user
}

test('自制料不继承其他标签的横版，录入和查询间同步，刷新、换账号和切账套后仍独立', async t => {
  const sharedKey = 'yj.print.labelPaper.a'
  const values = new Map([[sharedKey, '["100x75"]']])
  const user = setup(t, { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) }, 'a')
  const other = useLabelPaper('material:PU_ORDER')
  const entry = useSelfmadePaper()
  const query = useSelfmadePaper()
  assert.deepEqual([other.value, entry.value, query.value], ['100x75', '75x100', '75x100'])
  other.value = '75x100'
  const original = values.get(sharedKey)
  entry.value = '100x75'
  assert.equal(values.get(sharedKey), original)
  assert.deepEqual([other.value, query.value], ['75x100', '100x75'])
  const refreshed = await import('./useSelfmadePaper.js?reload')
  assert.equal(refreshed.useSelfmadePaper().value, '100x75')
  user.account = 'b'
  assert.equal(entry.value, '75x100')
  user.account = 'a'
  user.userInfo.factory = 'site-b'
  assert.equal(query.value, '75x100')
  user.userInfo.factory = 'site-a'
  assert.equal(entry.value, '100x75')
  query.value = '75x100'
  other.value = '100x75'
  assert.equal(entry.value, '75x100')
})

test('存储损坏或禁用时自制料安全回到竖版，本次选择仍有效', t => {
  const user = setup(t, {
    getItem(key) {
      if (user.account === 'blocked') throw new Error('blocked')
      return 'A4'
    },
    setItem() { throw new Error('read only') },
  }, 'damaged')
  const paper = useSelfmadePaper()
  for (const account of ['damaged', 'blocked']) {
    user.account = account
    assert.equal(paper.value, '75x100')
    paper.value = '100x75'
    paper.value = '70x50'
    assert.equal(useSelfmadePaper().value, '100x75')
  }
})
