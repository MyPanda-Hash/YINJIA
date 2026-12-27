import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleStockActions, sampleStockReady, sharedSampleGrants } from './sampleStock.js'
import { unwrapStrict } from '../panel-engine.js'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'

const user = (grants = '', receipt = 'view,add', shipment = 'view,add') => ({
  panelPerms: { RD_SAMPLE_EXT: 'view,' + grants, FINISH_IN: receipt, SALE_OUT: shipment },
})
const targets = account => sampleStockActions(account, 'RD_SAMPLE_EXT').map(a => a.target)

test('原有单侧权限在明确重新配置前保持原范围', () => {
  assert.deepEqual(targets({ isAdmin: true }), ['FINISH_IN', 'SALE_OUT'])
  assert.deepEqual(sampleStockActions({ isAdmin: true }, 'RD_SAMPLE_ND').map(a => a.target), ['FINISH_IN', 'SALE_OUT'])
  const account = user('sampleout')
  assert.deepEqual(sampleStockActions(account, 'RD_SAMPLE_ND'), [])
  account.panelPerms.RD_SAMPLE_ND = 'view,samplein'
  assert.deepEqual(sampleStockActions(account, 'RD_SAMPLE_ND').map(a => a.target), ['FINISH_IN'])
  assert.deepEqual(targets(account), ['SALE_OUT'])
  assert.deepEqual(targets({ ...user(), sampleStockGrants: ['samplein', 'sampleout'] }), [])
  assert.deepEqual(targets(user('samplein')), ['FINISH_IN'])
  assert.deepEqual(targets(user('sampleout')), ['SALE_OUT'])
  assert.deepEqual(targets(user('view_all,add,audit,samplein2')), [])
})

test('生单要求源单可见和对应目标的查看、新增权限', () => {
  const both = 'samplein,sampleout'
  assert.deepEqual(targets(user(both, 'view', 'add')), [])
  assert.deepEqual(targets(user(both, 'view,modify')), ['SALE_OUT'])
  assert.deepEqual(targets(user(both, 'view,add', 'view')), ['FINISH_IN'])
  const account = user(both)
  account.panelPerms.RD_SAMPLE_EXT = both
  assert.deepEqual(targets(account), [])
  assert.throws(() => unwrapStrict({ code: 403, message: '未获此样品生单权限' }), { code: 403 })
})

test('已审核和历史归档单可生成，空白、未保存、审批中、修改中和作废单禁用', () => {
  for (const state of ['已审核', '已归档']) {
    assert.equal(sampleStockReady('SP01', state, false), true)
    assert.equal(sampleStockReady('SP01', state, true), false)
    assert.equal(sampleStockReady(' ', state, false), false)
  }
  for (const state of ['草稿', '审批中', '待二级审批', '修改中', '已作废', '删除申请中']) {
    assert.equal(sampleStockReady('SP01', state, false), false)
  }
})

test('两个共用开关通过原面板权限保存，研发只入库、销售双向，隐藏来源不获授权', () => {
  const rows = ['RD_SAMPLE_EXT', 'RD_SAMPLE_ND'].map(panelCode => ({
    panelCode, sampleActions: [['samplein', '入'], ['sampleout', '出']], permsSet: new Set(['view', 'query']),
  }))
  const expectTargets = expected => {
    const account = user()
    for (const r of rows) {
      account.panelPerms[r.panelCode] = [...r.permsSet].join(',')
      assert.deepEqual(sampleStockActions(account, r.panelCode).map(a => a.target), expected)
    }
  }
  rows[0].permsSet.add('samplein')
  const grants = sharedSampleGrants(rows)
  assert.equal(grants.length, 2)
  assert.ok(grants[0].mixed)
  assert.ok(!rows[1].permsSet.has('samplein'))
  grants[0].set(true)
  expectTargets(['FINISH_IN'])
  grants[1].set(true)
  expectTargets(['FINISH_IN', 'SALE_OUT'])
  grants.forEach(g => g.set(false))
  expectTargets([])
  assert.ok(rows.every(r => r.permsSet.has('query')))
  rows[1].permsSet.clear()
  sharedSampleGrants(rows)[0].set(true)
  assert.equal(rows[1].permsSet.size, 0)
  rows[0].permsSet.clear()
  assert.ok(sharedSampleGrants(rows).every(g => g.disabled))
})

test('两种语言使用相同的中文动作键', () => {
  const names = sampleStockActions(user('samplein,sampleout'), 'RD_SAMPLE_EXT').map(a => a.name)
  assert.deepEqual(names, ['生成产成品入库单', '生成销售出库单'])
  for (const name of [...names, '样品生单', '开发与非开发样品共用，仅适用于已勾选可见的申请单。', '半选表示原权限不一致，重新勾选可统一。', '生单还需对应出入库单的可见和新增权限。', '样品单通过审核后才能生单', '未获此样品生单权限']) {
    for (const locale of [en, ja]) assert.ok(locale.biz[name] && locale.biz[name] !== name, name)
  }
})
