import { computed } from 'vue'

// PortalLayout 按路径缓存实例，useRoute 始终指向前台。只读本页签的参数，
// 关签时才使身份失效；重新打开同路径时由原有初始化流程重新取数。
export function usePanelTabIdentity(route, props, tabs) {
  const path = route.path
  const target = computed(previous => {
    if (route.path !== path) return tabs.tabs.some(tab => tab.path === path) ? previous : undefined
    return {
      panel: props.panelCode || props.panelCodeProp || route.params.panelCode,
      operation: route.meta.operationName || route.query.operationName || '新增流程',
      code: props.codeProp || route.query.code,
    }
  })
  return {
    panelCode: computed(() => target.value?.panel),
    operationName: computed(() => target.value?.operation),
    code: computed(() => target.value?.code),
  }
}

// 新增是一次性操作。路由替换完成前，配置加载和列表回调也可能再次请求处理它。
export function useNewEntry(route, router) {
  const path = route.path
  let handled
  return () => {
    const query = route.query
    if (route.path !== path || !query.new || query.docNo || query.focus || handled === query) return false
    handled = query
    router.replace({ path, query: { ...query, new: undefined } })
    return true
  }
}
