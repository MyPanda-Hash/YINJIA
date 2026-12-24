// 与后端 AccountIdentity 保持一致。只比较账号，不能用姓名替代。
const key = value => value.replace(/[A-Z]/g, c => c.toLowerCase())

export function sameAccount(a, b) {
  return typeof a === 'string' && typeof b === 'string' && !!a.trim() && key(a) === key(b)
}
