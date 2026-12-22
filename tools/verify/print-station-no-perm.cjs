/**
 * 2026-12-22 用户口径:自动打印是对所有登录用户开放的业务动作,不校验 PRINT_STATION 角色权限。
 *
 * 回归闸:PrintStationController 的 enqueue / pending / ack 入口不得再出现 requirePanelView;
 * 站点配置、删除、打印缓存配置/补打/删除/清空仍必须保留 PRINT_STATION 权限校验。
 *
 * 用法:`node tools/verify/print-station-no-perm.cjs`
 */
const fs = require('fs')
const path = require('path')

const file = path.join(__dirname, '..', '..', 'backend', 'src', 'main', 'java',
  'com', 'yinjia', 'mes', 'controller', 'PrintStationController.java')
const src = fs.readFileSync(file, 'utf8')

function windowAfter(method) {
  // 方法签名里可能有 @RequestParam(...) 这类带括号的注解,只锚定方法名与方法头前 800 字;
  // 权限校验原先紧跟方法体开头,因此这个窗口足够发现「又加回来了」。
  const re = new RegExp(`public\\s+[^;{]*\\b${method}\\s*\\(`)
  const m = re.exec(src)
  if (!m) throw new Error(`未找到方法 ${method}`)
  return src.slice(m.index, m.index + 800)
}

const printMethods = ['enqueue', 'pending', 'ack']
const adminMethods = ['station', 'saveStation', 'heartbeatApi', 'deleteStation',
  'saveCacheConfig', 'retryCache', 'deleteCache', 'clearCache']
let failed = false

for (const m of printMethods) {
  const body = windowAfter(m)
  if (body.includes('requirePanelView')) {
    console.error(`[FAIL] ${m} 仍在校验 PRINT_STATION 角色权限`)
    failed = true
  } else {
    console.log(`[OK] ${m} 不校验 PRINT_STATION 角色权限`)
  }
}
for (const m of adminMethods) {
  const body = windowAfter(m)
  if (!body.includes('requirePanelView')) {
    console.error(`[FAIL] ${m} 缺少 PRINT_STATION 配置页权限校验`)
    failed = true
  } else {
    console.log(`[OK] ${m} 保留 PRINT_STATION 权限校验`)
  }
}
if (failed) process.exit(1)
console.log('[PASS] 自动打印链路不依赖 PRINT_STATION 角色权限,配置管理仍受权限保护')
