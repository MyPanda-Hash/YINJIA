// 只用 Node 内置模块。建档时与实际输入逐字节比对，复验时只使用已提交的清单。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'

const here = fileURLToPath(new URL('.', import.meta.url))
const sha = buf => createHash('sha256').update(buf).digest('hex')
const prefix = 'assets/www/'

// APK 的签名块在中央目录之前，不能靠顺序扫描本地文件头找资源。
// 沿用 1.0.44 出包脚本的 ZIP32 读取方式，只接受 stored / deflate。
function webFiles(buf) {
  let end = buf.length - 22
  for (; end >= Math.max(0, buf.length - 65557); end--) {
    if (buf.readUInt32LE(end) === 0x06054b50 &&
        end + 22 + buf.readUInt16LE(end + 20) === buf.length) break
  }
  assert(end >= Math.max(0, buf.length - 65557), 'ZIP 中央目录缺失')
  const files = new Map()
  let pos = buf.readUInt32LE(end + 16)
  const count = buf.readUInt16LE(end + 10)
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(pos), 0x02014b50)
    const method = buf.readUInt16LE(pos + 10)
    const length = buf.readUInt32LE(pos + 20)
    const size = buf.readUInt32LE(pos + 24)
    const n = buf.readUInt16LE(pos + 28)
    const name = buf.toString('utf8', pos + 46, pos + 46 + n)
    const local = buf.readUInt32LE(pos + 42)
    pos += 46 + n + buf.readUInt16LE(pos + 30) + buf.readUInt16LE(pos + 32)
    assert(!name.includes('\\'), 'APK 路径含反斜杠 ' + name)
    if (!name.startsWith(prefix) || name.endsWith('/')) continue
    const key = name.slice(prefix.length)
    assert(!files.has(key), '重复资源 ' + name)
    assert.equal(buf.readUInt32LE(local), 0x04034b50)
    const nl = buf.readUInt16LE(local + 26)
    assert.equal(buf.toString('utf8', local + 30, local + 30 + nl), name)
    const start = local + 30 + nl + buf.readUInt16LE(local + 28)
    const data = buf.subarray(start, start + length)
    assert(method === 0 || method === 8, '未知压缩方法 ' + name)
    const bytes = method === 0 ? data : inflateRawSync(data, { maxOutputLength: size || 1 })
    assert.equal(bytes.length, size, name)
    files.set(key, bytes)
  }
  return files
}

function directoryFiles(dir) {
  const paths = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(d => d.isFile()).map(d => join(d.parentPath, d.name))
  return new Map(paths.map(p => [p.slice(dir.length + 1).split(sep).join('/'), readFileSync(p)]))
}

export function fingerprints(files) {
  return Object.fromEntries([...files.keys()].sort().map(k => [k, sha(files.get(k))]))
}

export function entryOf(files) {
  const entry = files.get('index.html')?.toString().match(/assets\/index-[\w-]+\.js/)?.[0]
  assert(entry && files.has(entry), '前端入口缺失')
  return entry
}

function compare(files, wanted) {
  const actual = fingerprints(files)
  const names = new Set([...Object.keys(actual), ...Object.keys(wanted)])
  const diff = [...names].filter(name => actual[name] !== wanted[name])
  assert.equal(diff.length, 0, '资源失配 ' + diff.length + ' 个 ' + diff.slice(0, 8).join(', '))
}

function snapshot([version, code, apkPath, webDir, output]) {
  const apk = readFileSync(apkPath)
  const files = webFiles(apk)
  const entry = entryOf(files)
  const hashes = fingerprints(directoryFiles(resolve(webDir)))
  compare(files, hashes)
  const record = { version, versionCode: Number(code), apkBytes: apk.length, apkSha256: sha(apk), entry, files: hashes }
  writeFileSync(output, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' })
  console.log(version, entry, files.size, record.apkSha256)
}

export function checkChunk(files, prefix, ...words) {
  const names = [...files.keys()].filter(k => k.startsWith('assets/' + prefix + '-') && k.endsWith('.js'))
  assert.equal(names.length, 1, prefix)
  const source = files.get(names[0]).toString()
  for (const word of words) assert(source.includes(word), prefix + ' 缺少 ' + word)
  return source
}

// 可传原始 APK 路径，默认查最新包目录和本机留存目录。缺包不能算验证成功。
export function verifyRelease(version, checks, path = process.argv[2]) {
  const record = JSON.parse(readFileSync(join(here, 'releases', version + '.json'), 'utf8'))
  assert.equal(record.version, version)
  const name = 'yinjia-mes-' + version + '.apk'
  const apkPath = path || ['dist', 'releases'].map(d => join(here, d, name)).find(existsSync)
  assert(apkPath, '缺少原始 APK，请在命令末尾传入 ' + name + ' 的实际路径')
  const apk = readFileSync(apkPath)
  assert.equal(apk.length, record.apkBytes, 'APK 大小不符')
  assert.equal(sha(apk), record.apkSha256, 'APK SHA-256 不符')
  const files = webFiles(apk)
  compare(files, record.files)
  assert.equal(entryOf(files), record.entry)
  checks(files)
  console.log('RESULT: PASS', version, files.size, record.entry, record.apkSha256)
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 7, '用法: node apk-release.mjs 版本 版本号 APK 前端目录 清单路径')
  snapshot(process.argv.slice(2))
}
