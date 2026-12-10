const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page("p1");
const res = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    s.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const label = [...document.querySelectorAll('td.rs-label')].find((td) => (td.textContent || '').trim() === '产品名称');
  const input = label && label.nextElementSibling && label.nextElementSibling.querySelector('input');
  if (!input) return { ok: false, reason: 'input not found' };
  setVal(input, '测试产品名称-20261210');
  input.blur();
  return { ok: true, value: input.value };
});
console.log(JSON.stringify(res, null, 2));
console.log(await page.screenshot({ path: 'C:/Users/vigna/ego/prodinfo-name-spec-carry-20261210/round-03-typed.png' }));
