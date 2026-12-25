// 在仓库根目录执行 node tools/archive/_work-report-chart-20261223/preview.mjs。
// 用项目自己的组件和统计函数生成离线样例，不连接账套。
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve('frontend')
const require = createRequire(resolve(root, 'package.json'))
const { compileScript, compileStyle, parse } = require('vue/compiler-sfc')
const { buildSync } = require('esbuild')
const dir = resolve(root, 'src/core/report')
const file = resolve(dir, 'WorkReportTable.vue')
const { descriptor } = parse(readFileSync(file, 'utf8'), { filename: file })
const source = compileScript(descriptor, { id: 'preview', inlineTemplate: true }).content
  .replace("import { tt } from '@/i18n'", 'const tt = text => text')
  .replace('export default ', 'const ReportTable = ')
const theme = readFileSync(resolve(root, 'src/styles/index.css'), 'utf8')
const css = compileStyle({ filename: file, id: 'preview', source: descriptor.styles[0].content }).code
const demo = `
  import { createApp } from 'vue'
  import { loadWorkSummary } from './workReportSummary.js'
  import { list } from '../../../../tools/archive/_work-report-chart-20261223/sample.mjs'
  loadWorkSummary(() => ({ list, totalSize: list.length })).then(summary => {
    createApp(ReportTable, { summary, page: 1, pageSize: 20 }).mount('#example')
  })
`
const result = buildSync({
  stdin: { contents: source + '\n' + demo, resolveDir: dir },
  write: false, bundle: true, minify: true, charset: 'utf8', platform: 'browser',
  define: { 'process.env.NODE_ENV': '"production"', __VUE_OPTIONS_API__: 'true',
    __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
})
const out = resolve('_scratch/work-report-table-20261223')
mkdirSync(out, { recursive: true })
const html = readFileSync(new URL('./sample.html', import.meta.url), 'utf8')
  .replace('/* theme */', () => theme + css)
  .replace('/* application */', () => result.outputFiles[0].text)
writeFileSync(resolve(out, 'preview.html'), html)
