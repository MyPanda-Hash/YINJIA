import { computed, shallowReactive } from 'vue'
import { useAppContext } from '../../core/panel-runtime.js'

// 录入和查询可以同时开着。只在这两个入口之间同步，不读写采购等标签的纸型历史。
const sizes = shallowReactive(new Map())

export function useSelfmadePaper() {
  const { user } = useAppContext()
  const key = computed(() => 'yj.print.selfmadePaper.' + JSON.stringify([
    user.userInfo?.factory || user.factory?.code || '', user.account || '',
  ]))
  return computed({
    get() {
      const name = key.value
      if (!sizes.has(name)) {
        let saved
        try { saved = globalThis.localStorage?.getItem(name) } catch { /* 仅使用本页记忆 */ }
        sizes.set(name, saved === '100x75' ? saved : '75x100')
      }
      return sizes.get(name)
    },
    set(id) {
      if (id !== '75x100' && id !== '100x75') return
      const name = key.value
      sizes.set(name, id)
      try { globalThis.localStorage?.setItem(name, id) } catch { /* 仅使用本页记忆 */ }
    },
  })
}
