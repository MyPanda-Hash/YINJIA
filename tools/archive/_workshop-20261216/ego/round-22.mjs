const task = await useTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
await page.click('loc=role:button[name="切换语言"]')
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('English')||l.includes('简体')||l.includes('日本語')).slice(-8))
