const task = await useTaskSpace('yinjia-manual-code-20261215')
const page = task.page('p1')
console.log(await page.evaluate(async()=>{
  try {await import('/@id/virtual:manual-code'); return ['loaded',document.body.innerText.slice(0,140)]}
  catch(e){return [e.message,e.stack?.slice(0,750)]}
}))
console.log(await page.snapshot())
