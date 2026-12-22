const task=await useTaskSpace('rd-save-20261217-0050')
const page=task.page('p1')
console.log(await page.evaluate(()=>{const user=JSON.parse(localStorage.getItem('mes_user')||'{}');return [location.origin,user.factory,user.userName,user.isAdmin,location.hash,JSON.parse(localStorage.getItem('mes_factory')||'{}')?.code,[...document.querySelectorAll('button')].map(b=>b.innerText.trim()).filter(t=>t.includes('YINJIA')),document.querySelector('script[type=module]')?.getAttribute('src'),[...document.querySelectorAll('[role=button]')].filter(e=>e.innerText.includes('测试库')).map(e=>[e.className,e.innerText.slice(0,28)])]}))
console.log((await page.snapshot()).slice(0,450))
