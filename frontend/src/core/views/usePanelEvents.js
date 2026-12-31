import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue'

// 失活时仍须保护后台页签中的草稿；交互和尺寸观察只属于前台页面。
// 非 KeepAlive 容器也使用 PanelxList，首次 mounted/activated 不能重复注册。
export function usePanelEvents(panel) {
  let active = false
  function beforeUnload(event) {
    if (!panel.hasUnsavedChanges()) return
    event.preventDefault()
    event.returnValue = ''
  }

  function activate() {
    if (active) return
    active = true
    document.addEventListener('click', panel.closeFilterPanel)
    document.addEventListener('click', panel.closeToolbarMenus)
    window.addEventListener('beforeprint', panel.onBeforePrintDoc)
    window.addEventListener('afterprint', panel.onAfterPrintDoc)
    window.addEventListener('keydown', panel.onDocPrintKey)
    window.addEventListener('resize', panel.measureDetailW)
    panel.startMeasuring()
  }

  function deactivate() {
    if (!active) return
    active = false
    document.removeEventListener('click', panel.closeFilterPanel)
    document.removeEventListener('click', panel.closeToolbarMenus)
    window.removeEventListener('beforeprint', panel.onBeforePrintDoc)
    window.removeEventListener('afterprint', panel.onAfterPrintDoc)
    window.removeEventListener('keydown', panel.onDocPrintKey)
    window.removeEventListener('resize', panel.measureDetailW)
    panel.stopMeasuring()
    document.body.classList.remove('doc-printing')
  }

  onMounted(() => {
    window.addEventListener('beforeunload', beforeUnload)
    activate()
  })
  onActivated(activate)
  onDeactivated(deactivate)
  onBeforeUnmount(() => {
    deactivate()
    window.removeEventListener('beforeunload', beforeUnload)
  })
}
