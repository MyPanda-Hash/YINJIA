/** 只读查找 MES、金蝶同步和打印代理日志。node tools/scripts/find-logs.mjs --help */
import { createReadStream } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { resolve, basename, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createGunzip } from 'node:zlib'
import { pipeline } from 'node:stream/promises'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: 'string', multiple: true },
    archive: { type: 'boolean' },
    help: { type: 'boolean' }
  }
})
if (values.help || !positionals.length || positionals.some(s => !s.trim())) {
  console.log('用法 node tools/scripts/find-logs.mjs [--dir 日志目录] [--archive] 关键词 [其他关键词...]')
  console.log('多个关键词需在同一行同时出现。--dir 可重复，--archive 包含历史 .log.gz。')
  process.exit(values.help ? 0 : 2)
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const defaults = ['logs', 'backend/logs', 'deploy/logs', 'deploy/print-agent'].map(p => resolve(root, p))
if (process.env.YINJIA_LOG_DIR) defaults.push(process.env.YINJIA_LOG_DIR)
const directories = new Set((values.dir ?? defaults).map(d => resolve(d)))
const names = /^(?:(?:access|backend|alerts)(?:\.\d{4}-\d{2}-\d{2}\.\d+)?|(?:stock-)?sync-\d{4}-\d{2}-\d{2}|agent)\.log(?:\.gz)?$/
let files = 0
let hits = 0

async function search(file) {
  const stream = createReadStream(file)
  const input = file.endsWith('.gz') ? createGunzip() : stream
  const read = async () => {
    let n = 0
    for await (const line of createInterface({ input, crlfDelay: Infinity })) {
      n++
      if (!positionals.every(word => line.includes(word))) continue
      hits++
      // 历史及外部日志可能含凭据，命中可疑行时仅报告位置。
      const sensitive = /password|passwd|secret|token|authorization|bearer |api[_-]?key|cookie|x-dc-key|口令|密码/i
      const safe = sensitive.test(line) ? '[疑似含凭据，已隐藏原文]' : line.replace(/\p{Cc}/gu, ' ')
      console.log(file + ':' + n + ' ' + safe)
    }
  }
  if (stream === input) await read()
  else await Promise.all([pipeline(stream, input), read()])
}

for (const dir of directories) {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isFile() || !names.test(entry.name) || (!values.archive && entry.name.endsWith('.gz'))) continue
      const file = join(dir, entry.name)
      files++
      try {
        await search(file)
      } catch (e) {
        console.error('读取失败', basename(file), e.message)
        process.exitCode = 1
      }
    }
  } catch (e) {
    if (!values.dir && e.code === 'ENOENT') continue
    console.error('日志目录不可用', dir, e.message)
    process.exitCode = 1
  }
}
console.error('检查文件', files, '匹配行', hits)
if (!files) process.exitCode = 1
