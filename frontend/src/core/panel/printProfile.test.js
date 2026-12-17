import test from 'node:test'
import assert from 'node:assert/strict'
import { loadPaperPref, savePaperPref, paperCss, paperSize, PAPER_SIZES, PRINT_PAPERS } from './printProfile.js'

test('普通打印与合单沿用本机旧纸型键，覆盖横向、纵向和自动', () => {
  const key = 'yj.print.paper.default'
  const store = new Map()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: k => store.get(k), setItem: (k, v) => store.set(k, v) },
  })
  try {
    assert.equal(loadPaperPref(), 'auto')
    assert.equal(loadPaperPref(null, 'ROLL241P'), 'ROLL241P', '未存过时可按调用方给的默认档(出货单=联单纵向)')
    for (const [id, size, css] of [
      ['auto', 'auto', 'size:auto'],
      ['autoP', 'auto', 'size:portrait'],
      ['autoL', 'auto', 'size:landscape'],
      ['A4', 'A4', 'size:A4 portrait;margin:10mm'],
      ['A4L', 'A4', 'size:A4 landscape;margin:8mm'],
      ['ROLL241', 'ROLL241', 'size:241mm 140mm;margin:4mm'],
      ['ROLL241P', 'ROLL241', 'size:140mm 241mm;margin:4mm'],
    ]) {
      savePaperPref(null, id)
      assert.equal(store.get(key), id)
      assert.equal(loadPaperPref(), id)
      assert.equal(paperSize(id), size)
      assert.equal(paperCss(id), '@page{' + css + '}')
    }
    store.set(key, 'unknown')
    assert.equal(loadPaperPref(), 'auto')
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  }
})

test('每种纸型都有默认档和横纵方向，联单默认横向', () => {
  for (const { id } of PAPER_SIZES) {
    const choices = PRINT_PAPERS.filter(p => p.size === id)
    assert.ok(choices.some(p => p.id === id))
    for (const label of ['横向', '纵向']) assert.equal(choices.filter(p => p.direction === label).length, 1)
  }
  assert.equal(PRINT_PAPERS.find(p => p.id === 'ROLL241').direction, '横向')
})
