// 旧版安卓相机锁竖屏，但保存了横向的传感器像素。仅识别原生桥生成的文件名。
const legacy = /^yj_photo_\d{13}\.jpg$/i
const current = /^yj_photo_\d{13}_v2\.jpg$/i

export function isNativePhoto(name) {
  return legacy.test(name) || current.test(name)
}

export function previewAngle(name, width, height) {
  return legacy.test(name) && width > height ? 90 : 0
}

// 仅改变查看方向。旧照片没有姿态信息，允许手动调整，下载始终使用未经修改的原件。
export function renderNativePhoto(win, blob, name, tt) {
  const doc = win.document
  doc.title = name
  const style = doc.createElement('style')
  style.textContent = `
    body { margin:0; background:#101315; color:white; font:14px system-ui,sans-serif;
      display:flex; flex-direction:column; height:100vh }
    header { display:flex; justify-content:center; align-items:center; gap:8px;
      flex-wrap:wrap; padding:8px; background:#24292d }
    button,a { color:white; border:1px solid #586267; background:transparent;
      text-decoration:none; font:inherit; border-radius:5px; padding:5px 10px; cursor:pointer }
    button:hover,a:hover { background:#384449 }
    main { flex:1; overflow:auto; display:flex }
    section { margin:auto; flex:none; position:relative; overflow:hidden }
    img { position:absolute; top:50%; left:50%; cursor:zoom-in }
  `
  doc.head.append(style)
  const bar = doc.createElement('header')
  const view = doc.createElement('main')
  const frame = doc.createElement('section')
  const img = doc.createElement('img')
  const link = doc.createElement('a')
  let angle = 0
  let fit = true
  function layout() {
    if (!img.naturalWidth) return
    const swap = angle % 180 !== 0
    const w = swap ? img.naturalHeight : img.naturalWidth
    const h = swap ? img.naturalWidth : img.naturalHeight
    const scale = fit ? Math.min(1, view.clientWidth / w, view.clientHeight / h) : 1
    frame.style.width = w * scale + 'px'
    frame.style.height = h * scale + 'px'
    img.style.transform = `translate(-50%, -50%) rotate(${angle}deg) scale(${scale})`
    img.style.cursor = fit ? 'zoom-in' : 'zoom-out'
    zoom.textContent = fit ? tt('原始大小') : tt('适应窗口')
  }
  function button(label, action) {
    const btn = doc.createElement('button')
    btn.textContent = label
    btn.onclick = () => { action(); layout() }
    bar.append(btn)
    return btn
  }
  button('↶ ' + tt('向左旋转'), () => { angle -= 90 })
  button('↷ ' + tt('向右旋转'), () => { angle += 90 })
  const zoom = button(tt('原始大小'), () => { fit = !fit })
  link.textContent = tt('下载原图')
  link.download = name
  link.href = win.URL.createObjectURL(blob)
  bar.append(link)
  frame.append(img)
  view.append(frame)
  doc.body.replaceChildren(bar, view)
  img.alt = name
  img.onclick = () => zoom.click()
  img.onload = () => {
    angle = previewAngle(name, img.naturalWidth, img.naturalHeight)
    layout()
  }
  img.onerror = () => { view.textContent = tt('图片加载失败') }
  win.addEventListener('resize', layout)
  // URL 属于预览窗口，关闭时由浏览器释放，保留长时间查阅后下载的能力。
  img.src = link.href
}
