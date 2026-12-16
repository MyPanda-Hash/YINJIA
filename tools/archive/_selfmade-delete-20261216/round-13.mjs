const task = await useTaskSpace('selfmade-delete-20261216-1315')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('English')||l.includes('日本語')||l.includes('简体中文')))
