const task=await useTaskSpace("成品复核1214")
const page=task.page("p1")
await page.click('loc=role:button[name="切换语言"]')
console.log((await page.snapshot()).split("\n").filter(x=>/English|日本語|中文/.test(x)).slice(-9))
