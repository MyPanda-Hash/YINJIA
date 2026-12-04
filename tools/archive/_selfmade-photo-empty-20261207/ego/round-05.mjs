// 2026-12-07 round-05:验证「点照片看大图」+「重拍按钮放大」
// 步骤:进单据页 → 用真实上传接口给第 1 件正面传一张测试图 → 点缩略图 → 检查遮罩大图 → 量按钮尺寸
const OUT = 'C:/Users/Lenovo/ego/selfmade-photo-empty-20261207'
const DOC = '_PROBE_20261207_C'

const entry = (await listTaskSpaces()).find((s) => s.name === 'selfmade-photo-empty-20261207')
const task = entry ? await taskSpace(entry.id) : await taskSpace('selfmade-photo-empty-20261207')
const page = task.page('p1')

await page.cdp('Emulation.setDeviceMetricsOverride', {
  width: 430, height: 2200, deviceScaleFactor: 2, mobile: true,
})

// 1) 传一张测试图(走真实 /attachment/upload;图是 canvas 现画的,不入库别的)
await page.goto(`http://127.0.0.1:8090/#/panelx/list/MOBILE_SELFMADE_PHOTO?no=${DOC}`, { timeout: 30000 })
await page.waitForTimeout(5000)

const upload = await page.evaluate(async (doc) => {
  const token = localStorage.getItem('mes_token') || ''
  const H = { Authorization: token.startsWith('Bearer') ? token : 'Bearer ' + token }
  const d = await (await fetch(`/api/px/selfmade/doc?no=${encodeURIComponent(doc)}`, { headers: H })).json()
  const row = (d?.data?.明细 || [])[0]
  if (!row) return { error: 'no rows', body: d }
  const anchor = row.正面锚点 || `正面照片-${row.行id}`
  // 画一张可辨识的测试图
  const cv = document.createElement('canvas')
  cv.width = 720; cv.height = 1080
  const g = cv.getContext('2d')
  g.fillStyle = '#0b6e4f'; g.fillRect(0, 0, 720, 1080)
  g.fillStyle = '#fff'; g.font = 'bold 84px sans-serif'; g.textAlign = 'center'
  g.fillText('正面测试图', 360, 470)
  g.font = 'bold 56px sans-serif'
  g.fillText('720x1080', 360, 590)
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'))
  const fd = new FormData()
  fd.append('file', new File([blob], 'ego-verify-front.png', { type: 'image/png' }))
  fd.append('panelCode', 'RD_SELFMADE')
  fd.append('docNo', doc)
  fd.append('field', anchor)
  const up = await fetch('/api/attachment/upload', { method: 'POST', headers: H, body: fd })
  const txt = await up.text()
  return { rowId: row.行id, anchor, status: up.status, resp: txt.slice(0, 160) }
}, DOC)

// 2) 重新载入页面,让界面按真实数据渲染
await page.goto(`http://127.0.0.1:8090/#/panelx/list/MOBILE_SELFMADE_PHOTO?no=${DOC}`, { timeout: 30000 })
await page.waitForTimeout(6000)

const before = await page.evaluate(() => {
  const img = document.querySelector('.sm-face-img')
  const retake = document.querySelector('.sm-btn-retake')
  const mini = document.querySelector('.sm-mini-btns .el-button')
  const box = (el) => (el ? { w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height), font: getComputedStyle(el).fontSize } : null)
  return {
    hasThumb: !!img,
    taskRetake: box(retake),
    miniBtn: box(mini),
    zoomHint: document.querySelector('.sm-hint-zoom')?.textContent?.trim() || '',
    viewerOpen: !!document.querySelector('.sm-viewer'),
  }
})

// 3) 点缩略图 → 应弹出遮罩大图
let shotViewer = null
if (before.hasThumb) {
  await page.click('.sm-face-img')
  await page.waitForTimeout(1200)
  const viewer = await page.evaluate(() => {
    const v = document.querySelector('.sm-viewer')
    const im = document.querySelector('.sm-viewer-img')
    const r = im?.getBoundingClientRect()
    return {
      open: !!v,
      srcPrefix: (im?.getAttribute('src') || '').slice(0, 12),
      naturalW: im?.naturalWidth || 0,
      naturalH: im?.naturalHeight || 0,
      shown: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
      caption: document.querySelector('.sm-viewer-cap')?.textContent?.trim() || '',
      bg: v ? getComputedStyle(v).backgroundColor : '',
    }
  })
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
  shotViewer = await page.screenshot({ path: `${OUT}/round-05-viewer.png` })
  // 点一下遮罩关掉
  await page.click('.sm-viewer')
  await page.waitForTimeout(800)
  const closed = await page.evaluate(() => !document.querySelector('.sm-viewer'))
  console.log(JSON.stringify({ upload, before, viewer, closedByTap: closed, shotViewer }, null, 2))
} else {
  console.log(JSON.stringify({ upload, before, note: '缩略图没出现,查看器未验证' }, null, 2))
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
const shotPage = await page.screenshot({ path: `${OUT}/round-05-page.png` })
console.log(JSON.stringify({ shotPage }, null, 2))
