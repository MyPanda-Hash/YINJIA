const task = await useTaskSpace('qc-standards-menu-20261217')
const page = task.page('p1')
for(const [kind, code] of [['材料','QC_INSP_REQ_SERIES'],['组装','QC_INSP_REQ']]) {
  const title = '来料检验规范（' + kind + '）'
  await page.hover('xpath=//div[contains(@class,"nav-group")]/span[normalize-space(.)="品质管理"]')
  await page.waitForFunction(() => document.querySelector('.fly-card .card-body')?.innerText.includes('流程监控及数据汇总'))
  console.log((await page.snapshot()).split('\n').filter(s=>s.includes(title)))
  await page.click('xpath=//div[contains(@class,"card-item")]/span[normalize-space(.)="' + title + '"]')
  await page.waitForFunction(({title,code}) => location.hash.endsWith('/' + code) &&
    document.querySelector('.tabsbar .tab.active')?.textContent.trim()===title &&
    !!document.querySelector('.qc-insp-sheet .rsp-page-tab') && document.title.startsWith(title),
    {title,code})
  console.log(await page.evaluate(()=>({
    path:location.hash,title:document.title, active:document.querySelector('.tabsbar .tab.active')?.innerText,
    tabs: [...document.querySelectorAll('.qc-insp-sheet .rsp-page-tab')].map(n=>n.innerText),
    fileView:document.querySelectorAll('.sf-page').length
  })))
}
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('切换语言')))
await page.click('loc=role:button[name="切换语言"]')
console.log((await page.snapshot()).split('\n').filter(s=>/English|日本語|中文/.test(s)))
