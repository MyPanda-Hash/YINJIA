// round-01(新空间):采购订单面板 → 看查询区字段 + 「生单」组 → 查 YJ-20261105-01 打开分批送料
const SHOT = 'C:/Users/Lenovo/ego/pu-label-free-generate-20261202';
const task = await taskSpace('pu-label-free-generate-20261202');
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page));
const sleep = (ms) => page.waitForTimeout(ms);
console.log({ taskSpaceId: task.spaceId, page: page.label });

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 });
await sleep(6000);

console.log(JSON.stringify(await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  return {
    hash: location.hash,
    tools: [...document.querySelectorAll('.tools .tb-group')].filter(vis)
      .map((g) => (g.textContent || '').replace(/\s+/g, ' ').trim()),
    queryLabels: [...document.querySelectorAll('.query-bar label, .qy label, .query label, .search-area label')].filter(vis)
      .map((l) => (l.textContent || '').trim()).slice(0, 20),
    inputs: [...document.querySelectorAll('input')].filter(vis)
      .map((i) => i.placeholder || i.className).slice(0, 20),
    docNo: (document.body.innerText.match(/单据：\S+/) || [''])[0],
  };
}), null, 2));
