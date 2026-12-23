import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryHistory, createRouter } from 'vue-router'
import { rdFormRedirect } from './rdFormRedirect.js'

test('两表旧入口兼容新单和已编号单，其他面板仍使用普通表单', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/panelx/form/:panelCode', component: {} },
      { path: '/panelx/list/:panelCode', component: {} },
    ],
  })
  router.beforeEach(rdFormRedirect)
  for (const code of ['RD_APPROVAL', 'RD_PROD_INFO']) {
    await router.push('/panelx/form/' + code)
    assert.equal(router.currentRoute.value.fullPath, '/panelx/list/' + code)
    await router.push({ path: '/panelx/form/' + code, query: { code: 'PI-A/B', keep: '1' }, hash: '#entry' })
    assert.equal(router.currentRoute.value.path, '/panelx/list/' + code)
    assert.deepEqual(router.currentRoute.value.query, { docNo: 'PI-A/B', keep: '1' })
    assert.equal(router.currentRoute.value.hash, '#entry')
  }
  await router.push('/panelx/form/RD_PLAN?code=PLAN1')
  assert.equal(router.currentRoute.value.fullPath, '/panelx/form/RD_PLAN?code=PLAN1')
})
