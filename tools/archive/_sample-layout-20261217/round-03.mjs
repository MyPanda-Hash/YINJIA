const task = await useTaskSpace('sample-layout-20261217')
const page = task.page('p1')
import {measure} from './measure.mjs'
await measure(task,page,'before')
