const task = await useTaskSpace('rd-trial-20261216')
const page = task.page('p1')
console.log(await page.evaluate(()=>({
  factory:[...document.querySelectorAll('button')].find(b=>b.textContent.includes('YINJIA-MES'))?.innerText,
  sheets:document.querySelectorAll('.progress-sheet').length,
  rows:[...document.querySelectorAll('.progress-sheet table tbody tr')].map(tr=>[...tr.cells].slice(0,6).map(td=>td.innerText.trim() || td.querySelector('input,textarea')?.value || '-')),
  structure:document.querySelector('.progress-sheet tbody tr')?.outerHTML.slice(0,330)
})))
