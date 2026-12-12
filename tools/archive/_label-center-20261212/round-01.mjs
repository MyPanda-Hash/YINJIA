// 按 README 复制到 _scratch 的子目录运行。只走 Chromium PDF 排版，不送打印队列。
import { readFile, writeFile } from 'node:fs/promises'
import { selfmadeLabelHtml, selfmadeLabelOf } from '../../frontend/src/business/selfmadeLabel.js'
import QRCode from '../../frontend/node_modules/qrcode/lib/index.js'

const task = await createTaskSpace('排查自制料标签偏移 20261212')
const page = task.page('p1')
await page.goto('about:blank')
const label = selfmadeLabelOf({ 材料名: 'TEST-A', 主批次: '260000000000', 总数量: 175 })
label.二维码图 = await QRCode.toDataURL(label.二维码内容, { margin: 1, width: 240, errorCorrectionLevel: 'M' })
const html = selfmadeLabelHtml([label])
const panel = new URL('../../frontend/src/core/panel/', import.meta.url)
const profile = await readFile(new URL('printProfile.js', panel), 'utf8')
const channel = await readFile(new URL('printChannel.js', panel), 'utf8')
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
await page.evaluate(async ({ profile, channel, html }) => {
  const moduleUrl = text => URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
  const { printInPage } = await import(moduleUrl(channel.replace('./printProfile.js', moduleUrl(profile))))
  window.print = () => { window.printCalled = true }
  window.mountLabel = async () => {
    window.printCalled = false
    if (!printInPage('自制料标识卡 TEST-0001', html)) throw new Error('printInPage failed')
    await document.querySelector('#yj-print-host .lbl img').decode()
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    if (!window.printCalled) throw new Error('Print layer not ready')
  }
}, { profile, channel, html })

for (const [width, height] of [[75, 100], [100, 120], [100, 150], [101.6, 152.4], [100, 75], [210, 297]]) {
  await page.evaluate(() => window.mountLabel())
  const { data } = await page.cdp('Page.printToPDF', {
    preferCSSPageSize: false, displayHeaderFooter: true,
    paperWidth: width / 25.4, paperHeight: height / 25.4,
    marginLeft: 0, marginRight: 0, marginTop: 0, marginBottom: 0,
  })
  const bytes = Buffer.from(data, 'base64')
  const name = width + 'x' + height
  await writeFile(new URL(name + '.pdf', import.meta.url), bytes)
  console.log(name, bytes.length, 'bytes')
}
