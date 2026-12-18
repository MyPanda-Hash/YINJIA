const task = await useTaskSpace('mix-forming-20261218-1237')
const page = task.page('p1')
await page.click('css=.prp-demand')
const lang=documentLang=>document.documentElement.lang!==documentLang
const before=await page.evaluate(()=>document.documentElement.lang)
await page.keyboard.press('Alt+l')
await page.waitForFunction(lang,before,{timeout:2000}).catch(()=>{})
console.log(await page.evaluate(()=>[document.documentElement.lang,document.activeElement.tagName,document.querySelector('.el-dialog:has(.prp-demand)')?.innerText.match(/.{0,12}(?:molding rate|本数を|成型换算率|換算率小於).{1,74}/i)?.[0]]))
