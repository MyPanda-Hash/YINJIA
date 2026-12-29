import { CanceledError } from 'axios'
import { captureSession, isCurrentSession } from './session.js'

// 登录页和未登录的语言、工厂选择不借用另一标签页刚写入的身份。
const anonymousPaths = new Set(['/base/factory/list', '/locale/list', '/locale/dict'])

export function installSessionRequests(client, currentUser, toLogin) {
  client.interceptors.request.use(config => {
    if (config.url === '/auth/login') return config
    const user = currentUser()
    if (!isCurrentSession(user)) {
      if (anonymousPaths.has(config.url)) return config
      throw new CanceledError('Session changed', config)
    }
    config.headers.Authorization = 'Bearer ' + user.token
    config.sessionCurrent = captureSession(user, false)
    return config
  }, error => { throw error }, { synchronous: true })

  function check(config) {
    if (config?.sessionCurrent && !config.sessionCurrent()) {
      throw new CanceledError('Session changed', config)
    }
  }
  client.interceptors.response.use(res => {
    check(res.config)
    return res.data
  }, err => {
    const config = err.config || err.response?.config
    check(config)
    // HTTP 200 内的业务 403 仍交给调用者。旧会话的认证错误不能清除新登录。
    if (config?.sessionCurrent && [401, 403].includes(err.response?.status)) {
      currentUser()?.logout()
      toLogin()
    }
    throw err
  })
}
