import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { excludedSaleOutIds } from './sync-core.mjs'

test('销售出库清理只匹配正式库和清单中的完整外部 ID', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sale-out-test-'))
  const file = join(dir, 'HSDZ_MES.sale-out-exclusions.json')
  const ids = () => excludedSaleOutIds('HSDZ_MES', 'SALE_OUT', dir)
  assert.equal(ids().size, 0)
  writeFileSync(file, '["1234567890123456789"]')
  try {
    assert.equal(ids().has('1234567890123456789'), true)
    assert.equal(ids().has('1234567890123456788'), false)
    assert.equal(excludedSaleOutIds('HSDZ_MES_TEST', 'SALE_OUT', dir).size, 0)
    assert.equal(excludedSaleOutIds('HSDZ_MES', 'SO_ORDER', dir).size, 0)
    writeFileSync(file, '[1234567890123456789]')
    assert.throws(ids, /字符串/)
  } finally {
    unlinkSync(file)
    rmdirSync(dir)
  }
})
