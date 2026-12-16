const task=await useTaskSpace('release-20261217-0032')
const page=task.page('p1')
await page.goto('http://36.140.66.163:8090/',{timeout:30000})
await page.waitForFunction(()=>document.querySelector('#app')?.innerText.trim().length>0,undefined,{timeout:18000})
const state=await page.evaluate(()=>({
  entry:[...document.scripts].map(x=>x.getAttribute('src')).find(x=>x?.includes('assets/index-')),
  rendered:document.querySelector('#app')?.innerText.trim().length>0,
  login:!!document.querySelector('input[type=password]'),
  failed:performance.getEntriesByType('resource').filter(x=>x.responseStatus>=400).length
}))
console.log(state)
if(!state.entry?.includes('index-D8x_zdiM.js')||!state.rendered||state.failed)throw Error('public page')
