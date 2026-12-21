const task = await useTaskSpace('wo-onhand-20261221-1453')
const page = task.page('p1')
for (const [lang,button] of [['English (en)','Refresh on-hand quantities'],['日本語 (ja)','現在庫数を更新'],['简体中文','刷新现存量']]) {
  await page.waitForSelector('text="'+lang+'"')
  await page.click('text="'+lang+'"')
  await page.waitForFunction(t => document.querySelector('.stock-tools button')?.innerText.trim() === t,button,{timeout:5000})
  console.log(await page.evaluate(()=>[...document.querySelectorAll('.stock-tools, .materials thead th:nth-child(3), .order-bom-details .issue')].map(el=>el.innerText)))
  if (lang !== '简体中文') {
    const toggle = (await page.snapshot()).split('\n').find(l => /Switch language|言語切替/.test(l))
    await page.click('@'+toggle.match(/ref=(\d+)/)[1])
  }
}
