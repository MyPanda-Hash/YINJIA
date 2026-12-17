const task = await createTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 });
await page.waitForTimeout(3000);
const info = await page.evaluate(() => ({
  href: location.href,
  title: document.title,
  inputs: [...document.querySelectorAll('input')].slice(0, 12).map((i) => ({
    type: i.type,
    placeholder: i.placeholder,
    value: i.value,
  })),
  buttons: [...document.querySelectorAll('button')].slice(0, 20).map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
  bodyText: (document.body.innerText || '').slice(0, 600),
}));
console.log(JSON.stringify(info, null, 2));
