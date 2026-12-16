const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
await page.click('.slv-bar button:has-text("加一列")')
await page.waitForSelector('.slv-add')
if((await page.snapshot({scope:'full_page'})).includes('列名（如：氟化钠）')) {
 await page.fill('.slv-add input[placeholder="列名（如：氟化钠）"]','40%')
 await page.click('loc=role:button[name="加入"]')
 await page.waitForFunction(()=>document.querySelector('.el-message'))
 console.log(await page.evaluate(()=>({warning:document.querySelector('.el-message').innerText,preview:[...document.querySelectorAll('.slv-pv th')].map(x=>x.textContent.trim())})))
}
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>/取消|保存|重复/.test(x)).slice(-8))
