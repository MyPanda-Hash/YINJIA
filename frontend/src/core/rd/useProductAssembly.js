import { h, onBeforeUnmount, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@/core/request'
import { panelViewError, unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'
import { assemblyPatch, assemblyVersions, automaticVersion } from './productAssembly.js'

async function chooseVersion(versions) {
  let selected = versions[0]
  const picker = h('select', {
    style: 'width:100%;padding:8px;border:1px solid #cdd5de;border-radius:4px',
    'aria-label': tt('选择组装清单版本'),
    onChange: e => { selected = versions[e.target.selectedIndex] },
  }, versions.map(v => h('option', { value: v.doc }, [v.doc, v.version, v.name].filter(Boolean).join(' · '))))
  await ElMessageBox.confirm(picker, tt('选择组装清单版本'), {
    confirmButtonText: tt('确定'), cancelButtonText: tt('取消'),
  })
  return selected
}

/** 仅在人工输入产品编号后失焦、回车或手动刷新时带入。打开、翻页与查看历史单据均不触发。 */
export function useProductAssembly(props, emit) {
  let revision = 0
  let pending
  let dirtyCode = false
  function reset() {
    revision++
    pending = null
    dirtyCode = false
  }
  watch([() => props.head, () => props.head?.单据编号, () => props.editable], reset, { flush: 'sync' })
  onBeforeUnmount(reset)
  function typed() {
    reset()
    dirtyCode = true
    emit('dirty')
  }
  async function resolve(head, code, turn, manual) {
    const current = () => turn === revision && head === props.head && props.editable &&
      code === String(head.产品编号 ?? '').trim()
    try {
      const data = unwrapStrict(await request.get('/rd/product/assemblyBom', { params: { code } }))
      if (!current()) return false
      const versions = assemblyVersions(data)
      const preferred = automaticVersion(versions)
      const version = versions.length > 1 && (manual || !preferred) ? await chooseVersion(versions) : preferred
      if (!current()) return false
      const patch = assemblyPatch(head, version, data?.产品名称)
      if (!version) ElMessage.info(tt('没有可用的组装清单，已保留原物料明细'))
      if (patch.confirm) {
        const warning = !patch.items ? tt('覆盖已有的产品名称？')
          : patch.name ? tt('覆盖已有的产品名称和物料明细？') : tt('覆盖已有的物料明细？')
        await ElMessageBox.confirm(warning, version?.doc || code, {
          type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消'),
        })
        if (!current()) return false
      }
      if (patch.name) head.产品名称 = patch.name
      if (patch.items) {
        head.detail ||= {}
        head.detail.items = patch.items
      }
      if (patch.name || patch.items) emit('dirty')
      if (version) ElMessage.success(tt('已带入组装清单') + ' ' + version.doc)
      return true
    } catch (err) {
      if (current() && err !== 'cancel' && err !== 'close') {
        ElMessage.warning(panelViewError(err, tt, '组装清单查询失败，可重新带入或手工填写'))
      }
      return false
    }
  }
  function commit(manual = false) {
    if (props.panelCode !== 'RD_PROD_INFO' || !props.editable) return true
    if (pending || (!manual && !dirtyCode)) return pending || true
    dirtyCode = false
    const code = String(props.head?.产品编号 ?? '').trim()
    if (!code || code.length > 100) {
      if (manual || code) ElMessage.warning(tt('请填写有效的产品编号'))
      return true
    }
    const turn = ++revision
    pending = resolve(props.head, code, turn, manual).finally(() => {
      if (turn === revision) pending = null
    })
    return pending
  }
  return { typed, commit }
}
