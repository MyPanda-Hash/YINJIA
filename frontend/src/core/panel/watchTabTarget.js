import { watch } from 'vue'
import { useRouter } from 'vue-router'

// 从链接进入后又手选了其他单据，去掉已过期的单号。下次点原链接时还能重新定位。
export function useDocLinkCleanup(route, router = useRouter()) {
  const path = route.path
  return selected => {
    const no = String(route.query.docNo || '').trim()
    if (route.path === path && no && no !== selected) {
      router.replace({ path, query: { ...route.query, docNo: undefined } })
    }
  }
}

// keep-alive 实例共享 route。切走时保留本页上次的目标，只有业务参数变化或页签显式刷新才重载。
export function watchTabTarget(route, readTarget, load) {
  const path = route.path
  let lastKey
  return watch(() => {
    if (route.path !== path) return lastKey
    return JSON.stringify([readTarget(), route.query._t])
  }, key => {
    lastKey = key
    return load()
  }, { immediate: true })
}
