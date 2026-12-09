/**
 * 2026-12-09 一次性校验脚本:APK 1.0.41 里烘进去的前端与 frontend/dist **逐文件 SHA-256 全等**。
 *
 * 跑法(仓库根):
 *   node tools/archive/_apk-1041-20261209/verify-apk.mjs
 *
 * 为什么必须有这一步:整包嵌入模式(assets/www = frontend/dist 的完整镜像),
 * "APK 里是不是新前端" 只看体积/文件名是验不出来的 —— 本轮要证明的是
 *  ① 每个文件都在、内容逐字节相同(0 失配 / 0 缺失 / 0 多余)、0 反斜杠条目;
 *  ② 1.0.40 之后那批改动确实在包里(扫码混料分锅+配料批次号 / 工序参与排产 / 产品文件 ?docNo= / 报工自审)。
 */
import { readFile, readdir, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, relative, sep } from 'node:path'
import { inflateRawSync } from 'node:zlib'

const ROOT = process.cwd()
const APK = join(ROOT, 'android', 'dist', 'yinjia-mes-1.0.41.apk')
const DIST = join(ROOT, 'frontend', 'dist')

const sha = (buf) => createHash('sha256').update(buf).digest('hex')

/** 读 zip 中央目录,拿每个条目的 (name, method, crc, csize, lsize, localHeaderOffset) */
async function readCentralDirectory(apkPath) {
  const fh = await readFile(apkPath)
  let eocd = -1
  for (let i = fh.length - 22; i >= 0 && i > fh.length - 22 - 65557; i -= 1) {
    if (fh.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('找不到 zip EOCD')
  const total = fh.readUInt16LE(eocd + 10)
  let off = fh.readUInt32LE(eocd + 16)
  const entries = new Map()
  for (let i = 0; i < total; i += 1) {
    if (fh.readUInt32LE(off) !== 0x02014b50) throw new Error('中央目录损坏 @' + off)
    const method = fh.readUInt16LE(off + 10)
    const csize = fh.readUInt32LE(off + 20)
    const nameLen = fh.readUInt16LE(off + 28)
    const extraLen = fh.readUInt16LE(off + 30)
    const commentLen = fh.readUInt16LE(off + 32)
    const localOff = fh.readUInt32LE(off + 42)
    const name = fh.slice(off + 46, off + 46 + nameLen).toString('utf8')
    entries.set(name, { name, method, csize, localOff })
    off += 46 + nameLen + extraLen + commentLen
  }
  return { buf: fh, entries }
}

/** 按中央目录条目解出原始字节(stored 直接切,deflate 用 inflateRaw) */
function readEntry({ buf }, e) {
  if (buf.readUInt32LE(e.localOff) !== 0x04034b50) throw new Error('本地文件头损坏:' + e.name)
  const nameLen = buf.readUInt16LE(e.localOff + 26)
  const extraLen = buf.readUInt16LE(e.localOff + 28)
  const start = e.localOff + 30 + nameLen + extraLen
  const raw = buf.slice(start, start + e.csize)
  return e.method === 0 ? raw : inflateRawSync(raw)
}

async function walk(dir, base = dir, out = []) {
  for (const d of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, d.name)
    if (d.isDirectory()) await walk(p, base, out)
    else out.push(relative(base, p).split(sep).join('/'))
  }
  return out
}

const zip = await readCentralDirectory(APK)
const distFiles = await walk(DIST)
let same = 0
const mismatch = []
const missing = []
for (const rel of distFiles) {
  const entryName = 'assets/www/' + rel
  const e = zip.entries.get(entryName)
  if (!e) { missing.push(rel); continue }
  const inApk = sha(readEntry(zip, e))
  const onDisk = sha(await readFile(join(DIST, rel)))
  if (inApk === onDisk) same += 1
  else mismatch.push(rel)
}
const apkWww = [...zip.entries.keys()].filter((n) => n.startsWith('assets/www/') && !n.endsWith('/'))
const extra = apkWww.filter((n) => !distFiles.includes(n.slice('assets/www/'.length)))
const backslash = apkWww.filter((n) => n.includes('\\'))

const apkSize = (await stat(APK)).size
console.log(JSON.stringify({
  apk: 'android/dist/yinjia-mes-1.0.41.apk',
  apkBytes: apkSize,
  apkSha256: sha(await readFile(APK)).toUpperCase(),
  distFiles: distFiles.length,
  apkAssetsWww: apkWww.length,
  identical: same,
  mismatch, missing, extra,
  backslashEntries: backslash.length,
}, null, 2))

const indexHtml = readEntry(zip, zip.entries.get('assets/www/index.html')).toString('utf8')
const entry = (indexHtml.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/) || [])[1]
console.log('入口 chunk: ' + entry)

const chunkOf = (prefix) => apkWww.find((n) => new RegExp('assets/' + prefix + '-[^/]+\\.js$').test(n))
const textOf = (prefix) => {
  const n = chunkOf(prefix)
  return n ? readEntry(zip, zip.entries.get(n)).toString('utf8') : ''
}

const checks = []
function expect(chunkPrefix, needles) {
  const src = textOf(chunkPrefix)
  const found = {}
  for (const nd of needles) found[nd] = src.includes(nd)
  checks.push({ chunk: chunkPrefix, chunkFile: chunkOf(chunkPrefix), found })
}

// 扫码混料分锅混料 + 配料批次号(1.0.41 头号改动)
expect('MobileMixDoc', ['最大混料重量', '本批应投', '提交本锅', '继续下一锅'])
// 电脑端混料记录:配料批次号 + 第 N 锅
expect('MixRecordList', ['配料批次号'])
// 产品文件点状态 ?docNo= 深链 + 本人自审
expect('PanelxList', ['?docNo=', '本人自审'])
// 工序「参与排产」
expect('ScheduleBoard', ['参与排产'])

console.log(JSON.stringify(checks, null, 2))

const ok = mismatch.length === 0 && missing.length === 0 && extra.length === 0
  && backslash.length === 0 && entry && checks.every((c) => c.chunkFile && Object.values(c.found).every(Boolean))
console.log(ok ? 'RESULT: PASS' : 'RESULT: FAIL')
process.exit(ok ? 0 : 1)
