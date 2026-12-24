/**
 * printChannel.js — 页面内打印通道(2026-10-20 统一)
 *
 * **全系统只留这一条出纸通道**:已分页 PDF 交给本页离屏 iframe 的内置阅读器。
 * HTML 则挂到 body 末尾一个隐藏层里,
 * 打印时用 `@media print` 把其它内容全部隐藏,再 `window.print()`;打完(`afterprint`)整层摘掉。
 *
 * 为什么不再弹窗(2026-10-18 现场「打印后整页卡死,刷新也无效,只能关标签」):
 *   ① 同源弹窗与主页面**共用一个渲染进程**——打印预览/虚拟打印机(WPS 虚拟 PDF)一卡,
 *      主页面跟着僵死;刷新还是同一个进程 ⇒ 救不回来。
 *   ② 每次打印再新开一个带整页二维码图片的窗口,窗口/内存堆积(先改成复用+自动关,但那只是缓解)。
 *   而**面板单据打印**走的是"主页面打印层 + window.print()",现场天天打、从来没卡过
 *   ⇒ 把全部纸质单据/标签都切到同一条路:
 *     · 打印工单(生产任务单)                 2026-10-19
 *     · 商品/仓位/采购入库单标识卡、采购订单、退货单、采购订单打印材料码、二维码标签  2026-10-20
 *
 * 用法:`printInPage(title, '<style>…</style><div>…</div>')`;返回 false = 浏览器拒了(调用方提示)。
 * ⚠ 内容里的 `<style>` 会作用于**整个文档**,类名请用专属名(如 `.card`/`.lb` 这类通用名
 *   要先确认全局没有同名样式),或直接用 `#yj-print-host` 前缀收窄——本工程全局 CSS 里
 *   `.card/.f/.lb/.v/.qr` 等只在 scoped 样式里出现(`src/styles/index.css` 无这些类),故可直接用。
 */
import { PRINT_BASE_CSS, paperCss } from './printProfile.js'

export const PRINT_HOST_ID = 'yj-print-host'
const PRINT_CSS_ID = 'yj-print-host-css'
/** 纸型覆盖样式(@page)的 id:挂在**打印层内部**,不进 head —— 见 doPrint 前的注入处 */
const PRINT_PAPER_ID = 'yj-print-paper'
/** 兜底清理:某些浏览器不触发 afterprint(定时器挂 3 分钟后自己摘层;打印对话框停得久也不至于被提前摘掉) */
const PRINT_GUARD_MS = 180000

/** 上一次打印的清理句柄:连点两次按钮 / 上一次 afterprint 没来(浏览器直接关页)时先收拾干净 */
let pendingCleanup = null

/**
 * 在当前页面打印 HTML 或已分页 PDF(不弹窗、不 document.write)。
 * @param {string} title 打印期间的 document.title(打印页眉/另存 PDF 的默认文件名)
 * @param {string} bodyHtml 待打印内容(可带 <style>);建议自带 `@page{size:…}` 控制纸张
 * @param {Object} [opts] 可选项
 * @param {Blob} [opts.pdf] 已分页的 application/pdf。忽略 HTML、标题和纸型，异步加载后只打印 PDF。
 * @param {string} [opts.paper] 纸型及打印方向档位(见 `printProfile.PRINT_PAPERS`)。
 *   不传 = 不改纸型,按模板自带的 `@page`/打印机默认走。
 * @param {Function} [opts.onDone] **打印结束**(afterprint / 兜底清理)后回调一次。
 *   用途:调用方原来在 `window.print()` 之后**紧接着**刷新数据/重绘 —— 而打印对话框打开期间
 *   渲染进程被浏览器占着,这时再发请求 + 重绘,界面看起来就是"卡死"(2026-10-29 供应商现场)。
 *   把刷新放到这个回调里,打印层摘掉之后再动 DOM。
 * @returns {boolean} true=已启动打印流程，无法确认是否实际出纸；false=未启动(调用方自行提示)
 */
export function printInPage(title, bodyHtml, opts) {
  const pdf = opts?.pdf
  if (pdf !== undefined && (globalThis.navigator?.pdfViewerEnabled === false ||
    !(pdf instanceof Blob) || pdf.type !== 'application/pdf' || !pdf.size)) return false
  if (pendingCleanup) pendingCleanup() // 先恢复原页面标题，再记录本次的还原值
  const prevTitle = document.title
  const onDone = typeof opts?.onDone === 'function' ? opts.onDone : null
  let timer = null
  let done = false
  let frame, pdfUrl
  const cleanup = () => {
    if (done) return
    done = true
    if (timer) clearTimeout(timer)
    if (frame) {
      frame.onload = frame.onerror = null
      try { frame.contentWindow?.removeEventListener?.('afterprint', cleanup) } catch { /* 阅读器已退出 */ }
    }
    try { document.getElementById(PRINT_HOST_ID)?.remove() } catch { /* 页面切换中忽略 */ }
    try { document.getElementById(PRINT_CSS_ID)?.remove() } catch { /* 同上 */ }
    if (pdfUrl) URL.revokeObjectURL(pdfUrl)
    if (!pdf && title) document.title = prevTitle
    window.removeEventListener?.('afterprint', cleanup)
    if (pendingCleanup === cleanup) pendingCleanup = null
    // 兜底清理(3 分钟)不是"真的打完了"——只有 afterprint 才算;但两种都回调,免得调用方永远等不到
    if (onDone) { try { onDone() } catch (e) { console.warn('[printChannel] onDone 回调失败:', e?.message || e) } }
  }
  try {
    pendingCleanup = cleanup
    timer = setTimeout(cleanup, PRINT_GUARD_MS)
    timer.unref?.() // node --test 不等 3 分钟
    if (pdf) {
      frame = document.createElement('iframe')
      frame.id = PRINT_HOST_ID
      frame.tabIndex = -1
      // 保留可渲染的视口，避免 Chromium 内置阅读器在隐藏或零尺寸 iframe 中无法初始化。
      frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1024px;height:768px;border:0;pointer-events:none'
      pdfUrl = URL.createObjectURL(pdf)
      frame.onerror = cleanup
      frame.onload = () => {
        if (done || !frame.onload) return
        frame.onload = null
        try {
          const viewer = frame.contentWindow
          viewer.addEventListener('afterprint', cleanup)
          window.addEventListener?.('afterprint', cleanup)
          viewer.print()
        } catch (e) {
          cleanup()
          console.warn('[printChannel] PDF 打印失败:', e?.message || e)
        }
      }
      frame.src = pdfUrl
      document.body.appendChild(frame)
      return true
    }
    const host = document.createElement('div')
    host.id = PRINT_HOST_ID
    host.innerHTML = bodyHtml
    document.body.appendChild(host)
    // 纸型/方向(2026-12-09):`opts.paper` 显式指定 @page(取值见 printProfile.PRINT_PAPERS)。
    // ⚠ 必须挂在**打印层内部**(body 里、模板 <style> **之后**):同级 @page 规则**后写者胜**,
    //   挂在 head 里会被模板自带的 `@page{size:…}` 盖掉,横竖怎么调都没反应。
    //   不传 = 不改纸型(按模板自带 @page 走);`auto` = 注入 `size:auto` 覆盖模板的 A4,
    //   让浏览器跟随打印机默认纸 —— 这才是真正的"自动横竖"。
    const paperRule = paperCss(opts?.paper)
    if (paperRule) {
      const ps = document.createElement('style')
      ps.id = PRINT_PAPER_ID
      ps.textContent = paperRule
      host.appendChild(ps)
    }
    const style = document.createElement('style')
    style.id = PRINT_CSS_ID
    // 屏幕上完全看不到这一层;打印时只留它,并把 html/body 的高度/溢出复位
    // (`html,body{height:100%}` 是应用外壳的全局样式,多页打印会被它裁掉后面的页)
    style.textContent = '@media screen{'
      // 屏幕上完全看不到这一层(用离屏定位 + 不可见,而不是 display:none:
      // 有些 Edge 版本在打印预览卡住时 display:none 会连带影响主界面,见下方注释)
      + '#yj-print-host{position:fixed!important;left:-10000px!important;top:0!important;'
      + 'width:210mm;opacity:0!important;pointer-events:none!important;z-index:-1!important}'
      + '}'
      + '@media print{body>*:not(#yj-print-host){display:none!important}'
      + 'html,body{height:auto!important;min-height:0!important;overflow:visible!important;'
      + 'background:#fff!important;margin:0!important;padding:0!important}'
      + '#yj-print-host{display:block!important;height:auto!important;overflow:visible!important;'
      + 'position:static!important;left:auto!important;opacity:1!important;width:auto!important;z-index:auto!important}}'
      // 打印基线(2026-12-09,见 printProfile.js 头):线一律纯黑 + 背景色强制打印。
      // 放在这里 = 一次覆盖**所有**版式,不用去 15 个模板里各改一遍。
      + PRINT_BASE_CSS
    document.head.appendChild(style)
    window.addEventListener?.('afterprint', cleanup)
    if (title) document.title = title
    // 等一帧让样式生效,再**等图片解码完**才拉起打印(2026-10-29 用户报障「打印会出现 Edge 无响应」)。
    //
    // 为什么不能只等一帧:材料码卡面里有二维码(data URL 图片)。一帧时它们往往还没解码,
    // 于是浏览器的**打印预览/光栅化要做在 window.print() 内部**(同步、冻结渲染进程)——
    // 界面就整个"未响应",打印机对话框关掉后才恢复,现场感受就是"卡很久"。
    // 先把图片解码好再 print,布局与光栅化都在主线程之外完成,对话框一弹立刻能响应。
    const imagesReady = (imgList) => {
      const imgs = imgList || []
      if (!imgs.length) return Promise.resolve()
      const one = (img) => {
        if (img.complete && img.naturalWidth > 0) return Promise.resolve()
        // decode() 是标准 API(Chrome/Edge 90+);老浏览器没有就退回 load 事件
        if (typeof img.decode === 'function') return img.decode().catch(() => {})
        return new Promise((res) => {
          img.addEventListener('load', res, { once: true })
          img.addEventListener('error', res, { once: true })
          setTimeout(res, 2000)   // 兜底:图片挂了也别把打印卡住
        })
      }
      return Promise.race([
        Promise.all(imgs.map(one)),
        new Promise((res) => setTimeout(res, 3000)),  // 整体兜底:3 秒还没好就照常打,不能一直等
      ])
    }
    // 把「等图 + 打印」包一层,并记录开始时间:打印预览若长时间回不来(打印机枚举卡住),
    // 用户看到的就是整页白屏。这里不做主动打断(主线程被冻时定时器也跑不动),
    // 但把耗时打到控制台,便于现场确认是"打印机枚举慢"而不是我们的排版慢。
    const doPrint = () => {
      if (done) return // 等图期间可能已切换到另一份打印任务
      const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now())
      try {
        window.print()
      } catch {
        cleanup()
        return
      }
      const cost = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
      if (cost > 3000) {
        // 打印预览超过 3 秒才回来:几乎都是**默认打印机枚举慢**(典型:WSD/网络打印机休眠或离线)。
        // 打印内容本身只有百来个节点,不可能排这么久(实测 560~630ms 走完 Chrome 的 printToPDF)。
        console.warn(`[printChannel] window.print() 阻塞了 ${Math.round(cost)}ms —— `
          + '打印预览要枚举默认打印机,请检查默认打印机是否在线(网络/WSD 打印机常见)。'
          + '临时办法:把默认打印机换成「Microsoft Print to PDF」或本机 USB 打印机再试。')
      }
    }
    // 先等一帧让样式/布局生效,再决定要不要等图片(否则偶发空白页)。
    //   · 打印层里**没有图片**(纯文字单据):与历史行为完全一致,一帧后直接 print;
    //   · 有图片(材料码/标签里的二维码 data URL):等它们解码完再 print ——
    //     否则打印预览的光栅化会做在 window.print() 内部(同步冻结渲染进程)。
    requestAnimationFrame(() => {
      if (done) return
      // ⚠ 用可选调用:单测桩的 DOM 元素没有 querySelectorAll,别让"等图片"这层把打印整条路弄挂
      const imgs = typeof host.querySelectorAll === 'function'
        ? Array.from(host.querySelectorAll('img'))
        : []
      if (!imgs.length) { doPrint(); return }
      imagesReady(imgs).finally(doPrint)
    })
    return true
  } catch (e) {
    cleanup()
    console.warn('[printChannel] 页面内打印失败:', e?.message || e)
    return false
  }
}

/** 打印层是否还挂在页面上(留痕/探针用;正常情况下打印结束即摘掉) */
export function isPrintHostMounted() {
  return !!document.getElementById(PRINT_HOST_ID)
}
