import { ref } from 'vue'

// 矩阵和流程分别管理请求。挂载与单据号回填可能同时触发同一个无参数的查询。
export function useProdDocLoad(fetchData, applyData) {
  // 首次挂载发起请求之前也不能显示空记录提示。
  const loading = ref(true)
  const error = ref('')
  let pending

  async function refresh() {
    loading.value = true
    error.value = ''
    try {
      const result = await fetchData()
      if (result?.code !== 200) {
        error.value = errorKey(result?.code)
      } else {
        applyData(result.data)
      }
    } catch (e) {
      error.value = errorKey(e?.response?.status ?? e?.code)
    } finally {
      loading.value = false
    }
  }

  function load() {
    pending ??= refresh().finally(() => { pending = undefined })
    return pending
  }
  return { loading, error, load }
}

function errorKey(code) {
  if (code === 403) return '无查看该面板的权限'
  if (['ECONNABORTED', 'ETIMEDOUT', 408, 504].includes(code)) return '查询超时，请重试'
  return '加载失败'
}
