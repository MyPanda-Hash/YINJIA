const task=await useTaskSpace("成品复核1214")
const page=task.page("p1")
console.log((await page.snapshot({scope:"full_page"})).split("\n").filter(x=>/撤销作业|分仓|备货仓|屏幕|测试库/.test(x)).slice(-12))
