const task=await useTaskSpace('手机扫码独立授权验证')
const page=task.page('p1')
console.log(await page.evaluate(()=>[...document.querySelectorAll('.mobile-perms th')].map(h=>h.innerText)))
await task.finish({keep:[]})
