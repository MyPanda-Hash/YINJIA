import test from 'node:test'
import assert from 'node:assert/strict'
import { API_ORIGIN, API_ORIGIN_KEY, apiBase, apiOrigin } from './appConfig.js'

test('网页使用同源接口，不内置手机默认地址', () => {
  assert.equal(API_ORIGIN, '')
  assert.equal(apiBase(), '')
})

test('手机优先使用原生设置，旧客户端仍可读取本地选择', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    for (const [key, descriptor] of [['window', previous], ['localStorage', storage]]) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  })
  const bridge = { getBaseUrl: () => 'https://native.example.test/' }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { YjNative: bridge } })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => key === API_ORIGIN_KEY ? 'https://saved.example.test/' : null,
  } })
  assert.equal(apiBase(), 'https://native.example.test')
  bridge.getBaseUrl = () => ''
  assert.equal(apiOrigin(), 'https://saved.example.test')
  assert.equal(apiBase(), 'https://saved.example.test')
})
