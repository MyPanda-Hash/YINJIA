const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
const snap = String(await page.snapshot()).split('\n').filter((l) => /language|Language|button/i.test(l)).slice(0, 25)
console.log(snap.join('\n'))
