import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from '@vue/compiler-dom'
import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'

const vue = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')
function fragment(start, end) {
  const a = vue.indexOf(start)
  const b = vue.indexOf(end, a)
  assert.ok(a > 0 && b > a)
  const { code } = compile(vue.slice(a, b + end.length), { mode: 'function', prefixIdentifiers: true })
  return new Function('Vue', code)(Vue)
}
const side = fragment('<div v-if="!isRdPanel && (reportListSelectable', "{{ tt('导出') }}</div>")
const footer = fragment('<template v-if="isRdPanel && !docOutputHiddenSet', '</template>')

for (const isAdmin of [false, true]) {
  for (const hasTemplate of [false, true]) {
    test(`研发单据只显示一个导出，管理员=${isAdmin}，有模板=${hasTemplate}`, async () => {
      const data = () => ({
        isRdPanel: true, user: { isAdmin }, reportListSelectable: false,
        panelCode: 'RD_SAMPLE_EXT', SAMPLE_PANELS: new Set(['RD_SAMPLE_EXT']),
        reportTemplates: hasTemplate ? [{}] : [], docOutputHiddenSet: new Set(),
        tt: x => x, isDisabled: () => false,
      })
      const html = await renderToString(Vue.createSSRApp({ data, render: side }))
      assert.equal(html.match(/>导出</g)?.length, 1)
      assert.doesNotMatch(html, />导出报表</)
      const app = Vue.createSSRApp({ data, render: footer })
      app.component('ElButton', { render() { return Vue.h('button', this.$slots.default()) } })
      const links = await renderToString(app)
      assert.equal(links.includes('选择报表模板'), hasTemplate)
      assert.doesNotMatch(links, /模板管理/)
    })
  }
}
