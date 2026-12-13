const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page("p1");
const rows = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll('.rs-t tr, table tr').forEach((tr) => {
    const t = (tr.innerText || '').replace(/\s+/g, ' ').trim();
    if (t.startsWith('产品名称')) {
      out.push({ text: t, html: tr.outerHTML.slice(0, 1200) });
    }
  });
  return out;
});
console.log(JSON.stringify(rows, null, 2));
