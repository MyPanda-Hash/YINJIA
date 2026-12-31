import { computed, shallowRef, toValue } from 'vue'
import { useAppContext } from '../panel-runtime.js'
import { DEFAULT_LABEL_PAPER, labelPaperChoices } from '../panel/labelPaper.js'

// 同一标签可以同时打开多个页签。记忆按账套、账号、打印入口隔离。
const preferences = new Map()

function initialPaper(key, account, choices) {
  try {
    const storage = globalThis.localStorage
    const saved = storage?.getItem(key)
    if (saved != null) return choices.includes(saved) ? saved : DEFAULT_LABEL_PAPER
    // 旧版只存账号的共用历史。首次沿用该入口原本会回填的纸型，以后不再写旧键。
    const recent = JSON.parse(storage?.getItem('yj.print.labelPaper.' + account) || '[]')
    if (Array.isArray(recent)) return recent.find(id => choices.includes(id)) || DEFAULT_LABEL_PAPER
  } catch { /* 记录损坏或禁用存储时仍可选纸 */ }
  return DEFAULT_LABEL_PAPER
}

// 复用弹窗时传入返回当前用途的 getter。不要用单号、译名或打印份数作 scope。
export function useLabelPaper(scope, extra) {
  const { user } = useAppContext()
  const choices = labelPaperChoices(extra)
  const selection = computed(() => {
    const name = toValue(scope)
    if (typeof name !== 'string' || !name.trim()) throw new TypeError('Label print scope required')
    const account = user.account || ''
    const factory = user.userInfo?.factory || user.factory?.code || ''
    const key = 'yj.print.labelPaperByScope.' + JSON.stringify([factory, account, name])
    if (!preferences.has(key)) {
      preferences.set(key, shallowRef(initialPaper(key, account, choices)))
    }
    return { key, paper: preferences.get(key) }
  })
  return computed({
    get: () => selection.value.paper.value,
    set(id) {
      if (!choices.includes(id)) return
      const { key, paper } = selection.value
      paper.value = id
      try {
        globalThis.localStorage?.setItem(key, id)
      } catch { /* 隐私模式下仅在本页保留。 */ }
    },
  })
}
