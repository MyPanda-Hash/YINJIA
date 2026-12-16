const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page = task.page('p1')
await page.click('xpath=//span[normalize-space(.)="打印" and @class="act-name"]/../following-sibling::span[@class="tb-caret"]')
console.log((await page.snapshot()).split('\n').filter(s=>/无金额|合单送货|打印采购/.test(s)))
