const task = await taskSpace(1);
const tabs = await task.tabs()
console.log(JSON.stringify(tabs.map((t) => ({ label: t.label, title: t.title, url: t.url, active: t.active, openedBy: t.openedBy }))))
const page = task.page("p1")
try { console.log("MAIN=" + await page.url()) } catch (e) { console.log("MAIN_ERR=" + String(e).slice(0, 120)) }
for (const t of tabs) {
  if (!t.label && t.openedBy === "agent") {
    const p = await task.adopt(t.page)
    console.log("ADOPT=" + p.label + " " + (await p.title()))
    const shot = await p.screenshot({ path: "D:/workspace/yinjia/tools/archive/_deploy-20261129/round-05-print-tab.png" })
    console.log("SHOT=" + shot)
  }
}
