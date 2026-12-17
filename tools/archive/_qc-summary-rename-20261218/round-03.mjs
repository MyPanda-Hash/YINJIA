const task = await useTaskSpace('qc-standards-menu-20261217')
const page = task.page('p1')
for(const [kind,code] of [['外部来料','QC_INSP_REC_DETAIL'],['自制','QC_SELF_INSP_REC_DETAIL']]){
  const title = '检验数据汇总表（'+kind+'）'
  await page.hover('xpath=//div[contains(@class,"nav-group")]/span[normalize-space(.)="品质管理"]')
  await page.waitForFunction(() => document.querySelector('.fly-card .card-body')?.innerText.includes('流程监控及数据汇总'))
  console.log((await page.snapshot()).split('\n').filter(s=>s.includes(title)))
  await page.click('xpath=//div[contains(@class,"card-item")]/span[normalize-space(.)="'+title+'"]')
  await page.waitForFunction(({title,code})=>location.hash.endsWith('/'+code)&&
    document.querySelector('.tabsbar .tab.active')?.textContent.trim()===title &&
    document.title.startsWith(title),{title,code})
  console.log(await page.evaluate(()=>({
    route:location.hash, active:document.querySelector('.tabsbar .tab.active')?.innerText, title:document.title,
    stats:document.querySelectorAll('.material-summary').length,
    grids:[...document.querySelectorAll('.el-table')].filter(n=>n.offsetWidth).map(t=>({cols:[...t.querySelectorAll('th')].slice(0,6).map(h=>h.innerText), rows:t.querySelectorAll('tr.el-table__row').length})),
    controls: [...document.querySelectorAll('button, .el-button, [title]')].filter(n=>n.offsetWidth && /导出|取消完成/.test(n.innerText||n.title)).slice(0,4).map(n=>n.innerText||n.title)
  })))
  console.log((await page.snapshot()).split('\n').filter(s=>/检验数据汇总表|导出|取消完成|检验数据记录单号|暂无数据|来料检验单号/.test(s)).slice(0,14))
}
