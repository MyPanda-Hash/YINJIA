// 一次性核对:两个新页面里所有 tt('…') 文案在 en.js / ja.js 是否都有词条
import { readFileSync } from 'node:fs'

const pages = [
  'D:/workspace/yinjia/frontend/src/views/modules/plan/WoBomSheet.vue',
  'D:/workspace/yinjia/frontend/src/views/mobile/MobileWoBomSheet.vue',
  'D:/workspace/yinjia/frontend/src/business/woBomSheet.js',
]
const locs = {
  en: 'D:/workspace/yinjia/frontend/src/i18n/locales/en.js',
  ja: 'D:/workspace/yinjia/frontend/src/i18n/locales/ja.js',
}

const collect = (text) => {
  const out = new Set()
  const re = /tt\(\s*'((?:[^'\\]|\\.)*)'\s*\)/g
  let m
  while ((m = re.exec(text))) out.add(m[1].replace(/\\'/g, "'"))
  return out
}

const keys = new Set()
for (const p of pages) for (const k of collect(readFileSync(p, 'utf8'))) keys.add(k)

for (const [loc, path] of Object.entries(locs)) {
  const text = readFileSync(path, 'utf8')
  const missing = [...keys].filter((k) => !text.includes("'" + k.replace(/'/g, "\\'") + "'"))
  console.log(`== ${loc}: 共 ${keys.size} 条,缺 ${missing.length} 条`)
  for (const k of missing) console.log('   ' + k)
}
