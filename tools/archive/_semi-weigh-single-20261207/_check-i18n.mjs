/**
 * _check-i18n.mjs — 扫这几个手机页里的 tt('…') 键,逐个确认 en.js 里有译名(AGENTS §2.1)
 *
 * 用法(在 frontend/ 下):node ../tools/archive/_semi-weigh-single-20261207/_check-i18n.mjs
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../../../frontend')
const en = readFileSync(join(root, 'src/i18n/locales/en.js'), 'utf8')

const pages = [
  'src/views/mobile/MobileSemiPrintDoc.vue',
  'src/views/mobile/MobileSemiPrint.vue',
  'src/views/mobile/MobileMixScan.vue',
  'src/views/mobile/MobileMixDoc.vue',
  'src/views/mobile/MobileMixQuery.vue',
  'src/views/mobile/MobileMixConfirm.vue',
]

let bad = 0
for (const p of pages) {
  const src = readFileSync(join(root, p), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  const keys = [...new Set([...src.matchAll(/tt\('([^']+)'\)/g)].map((m) => m[1]))]
  const has = (k) => en.includes(`'${k}':`) || en.includes(`'${k}';\n`)
  const miss = keys.filter((k) => !has(k))
  bad += miss.length
  console.log(`${p}  keys=${keys.length}  missing=${JSON.stringify(miss)}`)
}
process.exit(bad ? 1 : 0)
