// 在临时目录运行真实的构建前置检查，避免对项目安装包和发布清单动手。
import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const android = join(root, 'android')
const base = join(root, '_scratch', 'apk-1046-20261214')
mkdirSync(base, { recursive: true })
const tmp = mkdtempSync(join(base, 'guard-'))
const build = readFileSync(join(android, 'build.ps1'), 'utf8')
copyFileSync(join(android, 'sdk.ps1'), join(tmp, 'sdk.ps1'))
mkdirSync(join(tmp, 'releases'))
mkdirSync(join(tmp, 'dist'))
copyFileSync(join(android, 'releases', '1.0.46.json'), join(tmp, 'releases', '1.0.46.json'))
const sentinel = join(tmp, 'dist', 'yinjia-mes-1.0.48.apk')
writeFileSync(sentinel, 'keep')
const runner = join(tmp, 'build.ps1')

for (const [name, version, code, reason] of [
  ['有清单且无 APK，仍禁止同版本重打', '1.0.46', 47, /禁止覆盖/],
  ['换名但 versionCode 相同', '1.0.47', 47, /versionCode 须分别大于/],
  ['升号但版本名回退', '1.0.45', 48, /versionCode 须分别大于/],
  ['有同名文件且无清单，禁止覆盖', '1.0.48', 49, /禁止覆盖/],
  ['新版本能通过版本检查，到达缺少依赖的保护处', '1.0.47', 48, /ZXing/],
]) {
  test(name, () => {
    const body = build.replace(/^\$version = '[^']+'/m, "$version = '" + version + "'")
      .replace(/^\$versionCode = \d+/m, '$versionCode = ' + code)
    assert(body.includes("$version = '" + version + "'") && body.includes('$versionCode = ' + code))
    writeFileSync(runner, body)
    const run = spawnSync('pwsh', ['-NoProfile', '-File', runner], { cwd: tmp, encoding: 'utf8' })
    assert.equal(run.status, 1, run.error?.message)
    assert.match(run.stderr, reason)
    assert(!run.stdout.includes('[1/7]'))
    assert.equal(readFileSync(sentinel, 'utf8'), 'keep')
  })
}

const original = ['dist', 'releases'].map(d => join(android, d, 'yinjia-mes-1.0.46.apk')).find(existsSync)
test('即使长度相同，内容被改过的安装包也不能通过复验', { skip: !original }, t => {
  const apk = readFileSync(original)
  apk[100] ^= 1
  const altered = join(tmp, 'altered.bin')
  writeFileSync(altered, apk)
  t.after(() => unlinkSync(altered))
  const verify = fileURLToPath(new URL('./verify-apk.mjs', import.meta.url))
  const run = spawnSync(process.execPath, [verify, altered], { encoding: 'utf8' })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /APK SHA-256 不符/)
})
