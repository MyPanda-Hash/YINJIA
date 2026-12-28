import test from 'node:test'
import assert from 'node:assert/strict'
import { isNativePhoto, previewAngle, renderNativePhoto } from './nativePhotoPreview.js'

const old = 'yj_photo_1797600123456.jpg'
const fixed = 'yj_photo_1797600123456_v2.jpg'

test('仅旧安卓相机的横向文件默认右转，已正向、普通横图和新版照片不转', () => {
  assert.ok(isNativePhoto(old) && isNativePhoto(fixed))
  assert.equal(previewAngle(old, 1280, 960), 90)
  assert.equal(previewAngle(old, 960, 1280), 0)
  assert.equal(previewAngle(old, 960, 960), 0)
  assert.equal(previewAngle(fixed, 1280, 960), 0)
  for (const name of ['IMG_20261228.jpg', 'my_' + old, old + '.pdf', 'yj_photo_1.jpg', undefined]) {
    assert.equal(isNativePhoto(name), false)
    assert.equal(previewAngle(name, 1280, 960), 0)
  }
})

test('旋转后按新宽高适配，左右转和原始大小可往返，下载指向原件', () => {
  const nodes = {}
  const buttons = []
  const doc = {
    body: { replaceChildren() {} }, head: { append() {} },
    createElement(tag) {
      const el = { style: {}, append() {}, click() { this.onclick() } }
      if (tag === 'button') buttons.push(el)
      if (tag === 'main') Object.assign(el, { clientWidth: 1500, clientHeight: 800 })
      nodes[tag] = el
      return el
    },
  }
  const file = new Blob(['original'])
  const win = { document: doc, URL: { createObjectURL(b) { assert.equal(b, file); return 'blob:source' } },
    addEventListener(event, fn) { assert.equal(event, 'resize'); this.resize = fn } }
  renderNativePhoto(win, file, old, (s) => s)
  const { img, section, a } = nodes
  Object.assign(img, { naturalWidth: 1280, naturalHeight: 960 })
  img.onload()
  assert.deepEqual(section.style, { width: '600px', height: '800px' })
  assert.match(img.style.transform, /rotate\(90deg\)/)
  const [left, right, zoom] = buttons
  left.click()
  assert.match(img.style.transform, /rotate\(0deg\)/)
  right.click()
  zoom.click()
  assert.deepEqual(section.style, { width: '960px', height: '1280px' })
  img.click()
  nodes.main.clientWidth = 300
  win.resize()
  assert.deepEqual(section.style, { width: '300px', height: '400px' })
  assert.equal(a.download, old)
  assert.equal(a.href, 'blob:source')
})
