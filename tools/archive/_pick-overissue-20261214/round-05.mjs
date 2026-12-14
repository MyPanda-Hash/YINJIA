const task = await useTaskSpace('仓库超发验证-1214')
const page = task.page('p1')
for (const lang of ['en','ja','zh-CN']) {
  await page.selectOption('#locale',lang)
  const expected={en:'Overissued',ja:'過剰払出','zh-CN':'超发'}[lang]
  await page.waitForFunction(t=>document.querySelector('.mp-foot .mp-warn')?.textContent.includes(t),expected,{timeout:5000})
  console.log(await page.evaluate(()=>document.querySelector('.mp-foot').innerText))
}
await page.click('loc=role:button[name="提交本轮发料"]')
console.log((await page.snapshot()).split('\n').slice(-15))
