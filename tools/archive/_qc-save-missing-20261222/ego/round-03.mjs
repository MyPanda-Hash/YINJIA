const task = await useTaskSpace('qc-save-missing-20261222')
const page = task.page('p1')
console.log(await page.evaluate(() => ({
  route: location.hash,
  buttons: [...document.querySelectorAll('button')].map(b => ({ text: (b.innerText || '').trim(), cls: b.className })).filter(b => b.text),
  sideItems: [...document.querySelectorAll('.approval-layout button, .approval-actions button, .doc-actions button, .side-actions button')].map(b => (b.innerText || '').trim()),
  conclusion: document.querySelector('.rs-conclusion textarea')?.value ?? null,
  textareas: [...document.querySelectorAll('.record-basics textarea, .rs-t textarea')].slice(0, 6).map(t => t.value),
})))
