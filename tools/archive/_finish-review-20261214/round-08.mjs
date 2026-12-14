const task=await useTaskSpace("成品复核1214")
const page=task.page("p1")
console.log((await page.snapshot({scope:"full_page"})).slice(-990))
