const task = await taskSpace(1);
const page = task.page("p1");
await page.goto("http://36.140.66.163:8090/#/panelx/list/SALE_OUT");
await page.waitForTimeout(4000);
const info = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')].map((b) => b.innerText.trim()).filter(Boolean)
  const texts = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && /出货单|打印/.test(e.textContent || '')).map((e) => e.textContent.trim())
  return { buttons: [...new Set(btns)], printTexts: [...new Set(texts)].slice(0, 10) }
})
console.log(JSON.stringify(info))
console.log(await page.snapshot({ scope: "subtree", root: "@1" }).catch(() => ""))
