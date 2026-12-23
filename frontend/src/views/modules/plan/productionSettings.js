export function parsePercent(value) {
  const text = String(value).trim()
  if (!/^\d+(?:\.\d{1,2})?$/.test(text) || Number(text) > 100) return null
  return Number(text)
}

export function readPercent(response) {
  const value = response?.data?.允许超产比例
  return response?.code === 200 && typeof value === 'number' ? parsePercent(value) : null
}

// 1000 支的示例。先按百分比的百分之一转整数，避免浮点尾差。
export function exampleLimit(percent) {
  return (10000 + Math.round(percent * 100)) / 10
}
