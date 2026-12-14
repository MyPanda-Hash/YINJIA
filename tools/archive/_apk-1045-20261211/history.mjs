// 1.0.44 和 1.0.45 的发布记录均指定了同批 Git static。用该提交还原原机的换行格式。
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { entryOf, fingerprints, checkChunk, verifyRelease } from '../../../android/apk-release.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const git = (args, input) => execFileSync('git', args, { cwd: root, input, maxBuffer: 64 * 1024 * 1024 })
const refs = {
  '1.0.44': 'bc0cbb74208733ae657916a58951183ae0be5de6',
  '1.0.45': '8479287074bdace86d75444a4d0075df1320cac4',
}

function originalFiles(version) {
  const tree = refs[version] + ':backend/src/main/resources/static'
  const items = git(['ls-tree', '-rz', tree]).toString().split('\0').filter(Boolean)
    .map(line => line.split('\t')).map(([meta, path]) => [meta.split(' ')[2], path])
  const raw = git(['cat-file', '--batch'], items.map(([oid]) => oid + '\n').join(''))
  let pos = 0
  const files = new Map()
  for (const [oid, path] of items) {
    const end = raw.indexOf(10, pos)
    const [id, type, size] = raw.toString('ascii', pos, end).split(' ')
    assert(id === oid && type === 'blob', path)
    let data = raw.subarray(end + 1, end + 1 + Number(size))
    pos = end + 2 + Number(size)
    // 该 Windows 工作区仅 public/favicon.svg 由 Git 检出为 CRLF，Vite 原样复制。
    if (path === 'favicon.svg') data = Buffer.from(data.toString().replace(/\r?\n/g, '\r\n'))
    files.set(path, data)
  }
  assert.equal(files.size, 235)
  return files
}

function checkFiles(version, files) {
  const check = checkChunk.bind(null, files)
  check('MobilePickDoc', '提交本批', '结单')
  check('PanelxList', '联单', '选择送货单')
  check('MobileSemiPrintDoc', '物料水分')
  check('index', '使用记录汇总表', '设备使用汇总表', '241×140')
  check('selfmadeLabelPrint', '自制料标识卡')
  const pick = check('MobilePickList', '已领')
  const count = (pick.match(/fmtQty\s*\(/g) || []).length
  assert.equal(count, version === '1.0.44' ? 2 : 0)
  console.log('bareFmtQtyCalls', count)
}

export function verifyHistory(version) {
  const receipt = join(root, 'android/releases', version + '.json')
  const option = process.argv[2]
  const file = 'yinjia-mes-' + version + '.apk'
  const haveApk = ['dist', 'releases'].some(d => existsSync(join(root, 'android', d, file)))
  if (option !== '--source-only' && (option || haveApk)) {
    return verifyRelease(version, files => checkFiles(version, files))
  }
  const files = originalFiles(version)
  const record = JSON.parse(readFileSync(receipt, 'utf8'))
  assert.equal(record.version, version)
  assert.equal(record.entry, entryOf(files))
  assert.deepEqual(fingerprints(files), record.files)
  checkFiles(version, files)
  console.log('RESULT: SOURCE ONLY', refs[version], files.size, record.entry, '仅核对历史静态资源，未验证 APK')
}

// 两份原始 APK 的元数据来自 2026-12-11 出包记录，禁止覆盖已有清单。
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [version, code, hash] of [
    ['1.0.44', 45, 'b5db2ff2131a388cff580049ab0344d40da20d0589af4fe369bd18be7f974a7e'],
    ['1.0.45', 46, '7700493c603a90af24afbf914934b0b241fd304c92d03ff7eda01dac3f21976f'],
  ]) {
    const files = originalFiles(version)
    checkFiles(version, files)
    const manifest = { version, versionCode: code, apkBytes: 3507165, apkSha256: hash,
      entry: entryOf(files), files: fingerprints(files) }
    writeFileSync(join(root, 'android/releases', version + '.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
  }
}
