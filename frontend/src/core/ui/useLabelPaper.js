import { computed, shallowRef } from 'vue'
import { useAppContext } from '../panel-runtime.js'
import { DEFAULT_LABEL_PAPER, labelPaperChoices } from '../panel/labelPaper.js'

// 页签可能一直挂载。同账号共用选择记录，特殊纸型只在支持它的入口回填。
const preferences = new Map()
const valid = new Set([...labelPaperChoices('A4'), ...labelPaperChoices('70x50')])

function historyFor(key) {
  if (!preferences.has(key)) {
    let recent = []
    try {
      const stored = JSON.parse(globalThis.localStorage?.getItem(key) || '[]')
      if (Array.isArray(stored)) recent = stored.filter(id => valid.has(id))
    } catch { /* 存储被禁用或记录损坏时，仍可选择和打印。 */ }
    preferences.set(key, shallowRef(recent))
  }
  return preferences.get(key)
}

export function useLabelPaper(extra) {
  const { user } = useAppContext()
  const choices = labelPaperChoices(extra)
  const storageKey = () => 'yj.print.labelPaper.' + (user.account || '')
  return computed({
    get() {
      const recent = historyFor(storageKey()).value
      return recent.find(id => choices.includes(id)) || DEFAULT_LABEL_PAPER
    },
    set(id) {
      if (!choices.includes(id)) return
      const key = storageKey()
      const history = historyFor(key)
      history.value = [id, ...history.value.filter(old => old !== id)]
      try {
        globalThis.localStorage?.setItem(key, JSON.stringify(history.value))
      } catch { /* 隐私模式下仅在本页保留。 */ }
    },
  })
}
