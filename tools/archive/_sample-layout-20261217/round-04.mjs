const task = await useTaskSpace('sample-layout-20261217')
const page = task.page('p1')
import {measure} from './measure.mjs'
await page.reload()
await page.waitForFunction(()=>document.querySelectorAll('.as-panel-RD_SAMPLE_EXT .sg-td textarea').length===8)
await page.snapshot()
await measure(task,page,'after')
