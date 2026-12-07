// round-33: 审批后三处核对（目录消失 / 明细表出现 / 入库单草稿内容）
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

const t = () => page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '))

// ① 待检验目录（自制）:该行应消失
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4500)
out({
  catalog: await page.evaluate(() => ({
    rows: [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim()),
  })),
})
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-33-catalog-gone.png', fullPage: false })

// ② 检验数据记录明细表（自制）:该行状态
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC_DETAIL', { timeout: 60000 })
await page.waitForTimeout(4500)
out({
  detail: await page.evaluate(() => {
    const t2 = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    return [...document.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map(t2))
  }),
})
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-33-detail.png', fullPage: false })

// ③ 产成品入库单草稿
await page.goto('http://localhost:5173/#/panelx/list/FINISH_IN?docNo=FI-2026-12-0003', { timeout: 60000 })
await page.waitForTimeout(4500)
const fi = await page.evaluate(() => {
  const pick = (label) => {
    const cells = [...document.querySelectorAll('.approval-sheet td, .record-sheet td, .doc-sheet td, td')]
    for (let i = 0; i < cells.length - 1; i++) {
      if ((cells[i].textContent || '').trim() === label) {
        const v = (cells[i + 1].textContent || '').replace(/\s+/g, ' ').trim()
        if (v) return v
      }
    }
    return ''
  }
  return {
    status: (document.querySelector('.doc-status')?.innerText || '').trim(),
    no: pick('单据编号'),
    type: pick('业务类型'),
    inType: pick('入库类别'),
    batch: pick('批次号') || pick('批号'),
    bodyHead: (document.body.innerText || '').slice(0, 200),
    rows: [...document.querySelectorAll('tbody tr')].filter((r) => r.querySelectorAll('td').length >= 4).slice(0, 4).map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())),
  }
})
out({ finishIn: fi })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-33-finish-in.png', fullPage: false })
task.finish({ keep: [] })
