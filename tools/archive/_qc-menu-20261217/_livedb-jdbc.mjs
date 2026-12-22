// 本机缺 SQLCMD。本轮用仓库的 SqlRunner 读取相同的单列 SELECT，保留原测试的全部断言。
// 在仓库根目录运行，使用 JDK 25 和环境变量 YINJIA_SQL_PASS。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const test = pathToFileURL(resolve('frontend/src/core/views/recordSheetConfigs.livedb.test.js'))
const src = readFileSync(test, 'utf8')
const start = src.indexOf('const SQLCMD =')
const end = src.indexOf("\ntest('活库可连通")
if (start < 0 || end <= start) throw Error('请核对活库测试的连接代码')
const dir = resolve('_scratch/qc-menu-jdbc')
mkdirSync(dir, {recursive:true})
const runner = resolve(dir, 'livedb.mjs')
const jdbc = `
import { writeFileSync } from 'node:fs'
function queryLive(sql) {
  if (!/^SELECT [^;]+;$/i.test(sql)) throw Error('只允许单条 SELECT')
  const query = new URL('./query.sql', import.meta.url)
  writeFileSync(query, sql)
  const output = execFileSync('java', ['-Dstdout.encoding=UTF-8', '-cp', 'tools/lib/mssql-jdbc.jar',
    'tools/SqlRunner.java', 'jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;loginTimeout=8',
    'yinjia', 'env', '_scratch/qc-menu-jdbc/query.sql'], {encoding:'utf8'})
  return [...output.matchAll(/^  \\| (.*?) \\|/gm)].map(m => m[1].trim())
}
`
const code = src.slice(0, start).replace("from './recordSheetConfigs.js'", "from '" + new URL('./recordSheetConfigs.js',test) + "'")
  + jdbc + src.slice(end).replaceAll("new URL('../../router/index.js', import.meta.url)", "new URL('" + new URL('../../router/index.js',test) + "')")
writeFileSync(runner, code)
await import(pathToFileURL(runner))
