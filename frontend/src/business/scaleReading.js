// 专用接口以 kg 返回指定台车秤的重量。服务端判稳和计算样本年龄，
// 浏览器只叠加本次请求及收包后的单调耗时，不比较两台机器的时钟。
const MAX_AGE_MS = 10_000

export function scaleFailure(error) {
  const code = error?.response?.status ?? error?.code
  if (code === 401 || code === 403) return { status: 'denied' }
  if (['ECONNABORTED', 'ETIMEDOUT', 408, 504].includes(code)) return { status: 'timeout' }
  return { status: error?.response || Number.isInteger(code) ? 'failed' : 'network' }
}

export function scaleResponse(response, started, now, previous, expected) {
  if (response?.code !== 200) return response?.code ? scaleFailure(response) : { status: 'failed' }
  const data = response.data
  if (!expected || data?.deviceCode !== expected || data.pointCode !== 'W01') return { status: 'missing' }
  const { status, ageMs, valueNum, sampleId, unloadedId, deviceCode } = data
  if (['used', 'missing', 'offline', 'stale', 'alarm', 'negative'].includes(status)) return { status }
  if (!['stable', 'moving', 'zero'].includes(status)) return { status: 'failed' }
  if (!Number.isFinite(ageMs) || ageMs < 0) return { status: 'stale' }
  if (!Number.isFinite(valueNum) || (status === 'zero' ? valueNum !== 0 : valueNum <= 0)) {
    return { status: 'failed' }
  }
  if (status === 'stable' && (typeof sampleId !== 'string' || !sampleId.trim())) return { status: 'missing' }
  let expires = started + MAX_AGE_MS - ageMs
  // 同一采样重复返回（例如缓存响应）不能刷新有效期。
  if (sampleId && sampleId === previous?.sampleId) expires = Math.min(expires, previous.expires)
  if (now >= expires) return { status: 'stale', expires, sampleId }
  return { status, deviceCode, sampleId, unloadedId, value: valueNum, expires }
}

// 相同重量的两份料之间可能只短暂归零，卸秤标识使轮询间隙内的归零也可识别。
// 设备重启丢失标识、负值、报警或仅有正值漂移，都不能让刚记入的一份再次可记。
export function releasedSince(snapshot, reading) {
  if (!snapshot || snapshot.deviceCode !== reading?.deviceCode) return false
  if (reading.status === 'zero') return true
  return reading.sampleId !== snapshot.sampleId && !!reading.unloadedId
    && reading.unloadedId !== snapshot.unloadedId
}
