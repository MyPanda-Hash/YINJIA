const task = await useTaskSpace('selfmade-delete-20261216-1315')
const page = task.page('p1')
console.log((await page.snapshot()).slice(0,450))
if((await page.snapshot()).includes('name="YINJIA-MES"')){
 await page.click('loc=role:button[name="YINJIA-MES"]')
 console.log((await page.snapshot()).split('\n').filter(l=>l.includes('测试库')||l.includes('工厂')))
}
