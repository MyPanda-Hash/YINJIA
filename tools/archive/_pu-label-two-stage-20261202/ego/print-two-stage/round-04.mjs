// round-04: 看清当前 PU_ORDER 页面结构(列表?已打开的表单?) + 工具栏按钮
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

console.log(JSON.stringify(await page.evaluate(() => {
  const vis = (el) => !!el && el.getBoundingClientRect().height > 0;
  const tables = [...document.querySelectorAll('.el-table')].filter(vis).map((t, i) => ({
    i,
    h: Math.round(t.getBoundingClientRect().height),
    head: [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').trim()).filter(Boolean).slice(0, 10),
    rows: t.querySelectorAll('tbody tr').length,
  }));
  const btns = [...document.querySelectorAll('.tools button, .tools .tb-btn')].filter(vis)
    .map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim());
  const menus = [...document.querySelectorAll('.tools .tb-menu, .tools .tb-drop')].filter(vis)
    .map((m) => (m.textContent || '').replace(/\s+/g, ' ').trim());
  // 表单头(单号)与页标题
  const titleCandidates = [...document.querySelectorAll('.pl-head, .panel-head, .doc-no, .pl-title, .el-tabs__item.is-active')]
    .filter(vis).map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 8);
  const orderNo = (document.body.innerText.match(/YJ-\d{8}-\d+/g) || []).slice(0, 8);
  return { hash: location.hash, tables, btns, menus, titleCandidates, orderNo };
}), null, 2));
