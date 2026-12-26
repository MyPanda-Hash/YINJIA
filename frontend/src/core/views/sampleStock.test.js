import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleStockActions, sampleStockReady } from './sampleStock.js'
import { unwrapStrict } from '../panel-engine.js'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'

const user = (grants = '', receipt = 'view,add', shipment = 'view,add') => ({
  panelPerms: { RD_SAMPLE_EXT: 'view,' + grants, FINISH_IN: receipt, SALE_OUT: shipment },
})
const targets = account => sampleStockActions(account, 'RD_SAMPLE_EXT').map(a => a.target)

test('开发与非开发样品按面板和方向分别授权', () => {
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

test('两种语言使用相同的中文动作键', () => {
  const names = sampleStockActions(user('samplein,sampleout'), 'RD_SAMPLE_EXT').map(a => a.name)
  assert.deepEqual(names, ['生成产成品入库单', '生成销售出库单'])
  for (const name of [...names, '样品生单', '生单还需对应出入库单的可见和新增权限。', '样品单通过审核后才能生单', '未获此样品生单权限']) {
    for (const locale of [en, ja]) assert.ok(locale.biz[name] && locale.biz[name] !== name, name)
  }
})
