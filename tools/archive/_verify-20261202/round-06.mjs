const task = await taskSpace('verify-20261202')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const pairs = [...document.querySelectorAll('.q-pairs .q-pair')].map(p => ({
    label: (p.querySelector('.q-label')?.textContent || '').trim(),
    value: (p.querySelector('input')?.value ?? ''),
  }))
  const signs = [...document.querySelectorAll('.q-signrow .q-signitem')].map(p => ({
    label: (p.querySelector('.q-signitem-label')?.textContent || '').trim(),
    value: (p.querySelector('input')?.value ?? ''),
  }))
  const sections = [...document.querySelectorAll('.q-section')].map(s => {
    const t = (s.querySelector('.q-section-title, .q-label, .q-name')?.textContent || '').replace(/\s+/g,' ').trim()
    return { title: t.slice(0, 40), checks: [...s.querySelectorAll('.q-check')].map(c => (c.textContent||'').trim()), note: s.querySelector('textarea')?.value || '' }
  })
  return { pairs: pairs.slice(0, 12), signs, sections: sections.slice(0, 8), docno: document.querySelector('.rs-docno-input, .as-docno-input')?.value || '' }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-06-bhc-values.png' })
