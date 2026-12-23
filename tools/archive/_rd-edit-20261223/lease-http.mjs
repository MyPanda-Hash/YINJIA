// 仅限本机隔离后端和测试账套。运行前注入 YINJIA_SQL_PASS、YJ_TEST_ADMIN_PASS、YJ_TEST_CP_PASS。
// node tools/archive/_rd-edit-20261223/lease-http.mjs （约 65 秒，真实等待 60 秒租约到期）
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import sql from '../../../deploy/node_modules/mssql/index.js'

const api = 'http://127.0.0.1:18091/api'
const factory = 'YJ_TEST'
const db = 'HSDZ_MES_TEST'
const tag = 'EDIT-' + randomUUID().replaceAll('-', '').slice(0, 16)
const product = { code: 'RD_PROD_INFO', table: 'rd_prod_info_head', lines: 'rd_prod_info_detail', field: '产品名称' }
const approval = { code: 'RD_APPROVAL', table: 'rd_approval', lines: 'rd_approval_detail', field: '立项背景' }
const schemas = [product, approval]
const actors = ['admin', 'cp']
const issued = new Set()

async function request(path, token, body, lock) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  if (lock) {
    headers['X-Edit-Lease'] = lock.leaseId
    headers['X-Edit-Revision'] = String(lock.revision)
  }
  const res = await fetch(api + path, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers, redirect: 'error',
    signal: AbortSignal.timeout(30000),
  })
  const json = await res.json()
  return { http: res.status, code: json.code, message: json.message, data: json.data }
}

function ok(reply) {
  assert.equal(reply.http, 200, `HTTP ${reply.http} ${reply.message}`)
  assert.equal(reply.code, 200, reply.message)
  return reply.data
}

function denied(reply) {
  assert.equal(reply.http, 409, `Expected conflict, HTTP ${reply.http} ${reply.message}`)
  assert.equal(reply.code, 409)
  assert.match(reply.message, /编辑权|单据已更新/)
}

async function login(userName) {
  const password = process.env[`YJ_TEST_${userName.toUpperCase()}_PASS`]
  assert.ok(actors.includes(userName) && password)
  const { user, token } = ok(await request('/auth/login', null, { userName, password, factory }))
  assert.ok(token)
  for (const identity of [user, ok(await request('/auth/userinfo', token))]) {
    assert.equal(identity.factory, 'YJ_TEST')
    assert.equal(identity.userName, userName)
  }
  return { userName, token }
}

function payload(schema, suffix) {
  const data = { [schema.field]: tag + suffix, detail: { items: [] } }
  if (schema === product) data.产品编号 = suffix === '-duplicate' ? tag + '-dup' : tag
  return data
}

async function save(actor, schema, no, suffix, lock, buttonName = '保存为草稿') {
  if (no) assert.ok(issued.has(no))
  const formData = { ...payload(schema, suffix), 编号: no }
  const reply = await request('/px/callButton', actor.token, { panelCode: schema.code, buttonName, formData }, lock)
  if (!no && reply.data?.编号) {
    issued.add(reply.data.编号)
    console.log('新建', schema.code, reply.data.编号)
  }
  return reply
}

async function edit(actor, schema, docNo, action, { leaseId, revision }) {
  assert.ok(issued.has(docNo))
  return ok(await request('/px/docEdit', actor.token, { panelCode: schema.code, docNo, action, leaseId, revision }))
}

function lease(result) {
  assert.equal(result.单据状态, '草稿')
  assert.ok(result.__editLease && Number.isSafeInteger(result.__editRevision))
  return { leaseId: result.__editLease, revision: result.__editRevision }
}

async function together(operations) {
  const settled = await Promise.allSettled(operations)
  for (const item of settled) if (item.status === 'rejected') throw item.reason
  return settled.map(item => item.value)
}

async function exercise(pool, schema, admin, cp) {
  const created = ok(await save(admin, schema, '', '-initial'))
  const no = created.编号
  const first = lease(created)
  assert.ok(issued.has(no))
  const command = (who, action, lock) => edit(who, schema, no, action, lock)
  const acquire = (who, revision) => command(who, 'acquire', { revision })
  const busy = await acquire(cp, first.revision)
  assert.ok(!busy.granted && !busy.leaseId && busy.editor === admin.userName)
  assert.ok(!(await acquire(admin, first.revision)).granted, '同一账号的另一页签不得抢占')
  assert.ok((await command(admin, 'renew', first)).granted)
  denied(await save(cp, schema, no, '-foreign', first))
  for (const button of ['保存为草稿', '提交审批', '删除']) {
    denied(await save(admin, schema, no, '-missing', null, button))
  }
  assert.ok(!(await command(admin, 'release', first)).editor)
  const race = await together([acquire(admin, first.revision), acquire(cp, first.revision)])
  assert.equal(race.filter(x => x.granted).length, 1)
  const winner = race.find(x => x.granted)
  const loser = race.find(x => !x.granted)
  assert.ok(!loser.leaseId && loser.editor === winner.editor)
  const who = winner.editor === cp.userName ? cp : admin
  assert.ok(!(await command(who, 'release', winner)).editor)
  const second = await acquire(cp, first.revision)
  assert.ok(second.granted && second.leaseId !== first.leaseId)
  assert.ok(!(await command(admin, 'renew', first)).granted)
  assert.equal((await command(admin, 'release', first)).editor, cp.userName)
  denied(await save(admin, schema, no, '-released', first))
  const third = lease(ok(await save(cp, schema, no, '-handover', second)))
  assert.equal(third.revision, first.revision + 1)
  denied(await save(cp, schema, no, '-stale', { ...third, revision: first.revision }))
  const parallel = await together(['-a', '-b'].map(s => save(cp, schema, no, s, third)))
  assert.equal(parallel.filter(x => x.http === 200).length, 1)
  denied(parallel.find(x => x.http !== 200))
  const latest = lease(ok(parallel.find(x => x.http === 200)))
  assert.equal(latest.revision, third.revision + 1)
  const expected = tag + (parallel[0].http === 200 ? '-a' : '-b')
  const list = ok(await request('/px/queryFormDataList', admin.token,
    { panelCode: schema.code, condition: { _docNo: no }, pageNo: 1, pageSize: 10 })).list
  const current = list.find(x => x.编号 === no)
  assert.equal(current?.__editRevision, latest.revision)
  assert.equal(current[schema.field], expected)
  assert.ok(!current.__editLease)
  const row = (await pool.request().input('n', no).query(`
    SELECT [${schema.field}] val, asp_user1 creator FROM dbo.${schema.table} WHERE 单据编号=@n`)).recordset[0]
  assert.equal(row.val, expected)
  assert.equal(row.creator.trim(), admin.userName)
  assert.ok((await command(cp, 'renew', latest)).granted)
  console.log(schema.code, no, '抢锁、转由其他账号编辑、无锁拦截、同版本并发保存、列表版本 PASS')
  return async () => {
    assert.ok(!(await command(cp, 'renew', latest)).granted)
    assert.ok(!(await acquire(admin, first.revision)).granted)
    const fresh = await acquire(admin, latest.revision)
    assert.ok(fresh.granted && fresh.leaseId !== latest.leaseId)
    denied(await save(cp, schema, no, '-expired', latest))
    const saved = lease(ok(await save(admin, schema, no, '-final', fresh)))
    assert.equal(saved.revision, latest.revision + 1)
    assert.ok(!(await command(admin, 'release', saved)).editor)
    console.log(schema.code, no, '过期不能续租、旧版本抢锁失败、接手后失效令牌不可写 PASS')
  }
}

async function cleanup(pool, schema, baseline) {
  // 限本次随机标记、两名测试账号及本轮开始后的号池行，失败的并发请求也按标记复核。
  const result = await pool.request().input('tag', tag).input('start', sql.BigInt, baseline).input('p', schema.code).query(`
    SET XACT_ABORT ON;
    IF DB_NAME() <> N'HSDZ_MES_TEST' THROW 51000,N'仅允许测试账套',1;
    BEGIN TRAN;
    DECLARE @docs TABLE (no nvarchar(100) PRIMARY KEY);
    INSERT @docs SELECT 单据编号 FROM dbo.${schema.table} WITH (UPDLOCK,HOLDLOCK)
      WHERE [${schema.field}] LIKE @tag+'-%' AND asp_user1 IN ('admin','cp');
    IF EXISTS (SELECT 1 FROM @docs d WHERE NOT EXISTS (SELECT 1 FROM s_allno n WHERE n.dh=d.no
        AND n.id>@start AND n.asp_user1 IN ('admin','cp')))
      THROW 51001,N'号池不匹配',1;
    DELETE FROM dbo.${schema.lines} WHERE 单据编号 IN (SELECT no FROM @docs);
    DELETE FROM yj_form_approval WHERE panel_code=@p AND form_no IN (SELECT no FROM @docs);
    DELETE FROM yj_doc_status WHERE panel_code=@p AND doc_no IN (SELECT no FROM @docs);
    DELETE FROM yj_doc_edit_lease WHERE panel_code=@p AND doc_no IN (SELECT no FROM @docs);
    DELETE FROM dbo.${schema.table} WHERE 单据编号 IN (SELECT no FROM @docs);
    DELETE FROM s_allno WHERE id>@start AND asp_user1 IN ('admin','cp') AND dh IN (SELECT no FROM @docs);
    SELECT no FROM @docs;
    SELECT (SELECT COUNT(*) FROM dbo.${schema.lines} WHERE 单据编号 IN (SELECT no FROM @docs)) AS lines,
           (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=@p AND form_no IN (SELECT no FROM @docs)) AS trail,
           (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=@p AND doc_no IN (SELECT no FROM @docs)) AS statusRows,
           (SELECT COUNT(*) FROM yj_doc_edit_lease WHERE panel_code=@p AND doc_no IN (SELECT no FROM @docs)) AS locks,
           (SELECT COUNT(*) FROM dbo.${schema.table} WHERE 单据编号 IN (SELECT no FROM @docs)) AS heads,
           (SELECT COUNT(*) FROM s_allno WHERE dh IN (SELECT no FROM @docs)) AS numbers;
    COMMIT;`)
  for (const { no } of result.recordsets[0]) issued.delete(no)
  const counts = result.recordsets[1][0]
  console.log(schema.code, '清理', result.recordsets[0], '残留', counts)
  assert.ok(Object.values(counts).every(n => n === 0))
}

assert.ok(process.env.YINJIA_SQL_PASS)
const pool = await sql.connect({
  server: '127.0.0.1', port: 1433, database: db, user: 'yinjia', password: process.env.YINJIA_SQL_PASS,
  options: { encrypt: false, trustServerCertificate: true },
})
try {
  const [admin, cp] = await together(actors.map(login))
  const { name, baseline } = (await pool.request().query(
    'SELECT DB_NAME() name, COALESCE(MAX(id),0) baseline FROM dbo.s_allno')).recordset[0]
  assert.equal(name, 'HSDZ_MES_TEST')
  for (const s of schemas) {
    const probe = await pool.request().input('tag', tag).input('p', s.code).input('label', s.field).query(`
      SELECT (SELECT COUNT(*) FROM ${s.table} WHERE [${s.field}] LIKE @tag+'-%') occupied,
        (SELECT COUNT(*) FROM yj_field WHERE panel_code=@p AND label=@label AND col_name=@label) mapped`)
    assert.equal(probe.recordset[0].occupied, 0)
    assert.ok(probe.recordset[0].mapped > 0)
  }
  console.log(db, actors, tag)
  try {
    const afterTimeout = []
    for (const schema of schemas) afterTimeout.push(await exercise(pool, schema, admin, cp))
    const duplicate = await together([admin, cp].map(user => save(user, product, '', '-duplicate')))
    assert.equal(duplicate.filter(x => x.http === 200).length, 1)
    const blocked = duplicate.find(x => x.http !== 200)
    assert.equal(blocked.http, 409, blocked.message)
    assert.match(blocked.message, /产品编号.*占用/)
    console.log('相同新产品编号并发新建仅一张成功 PASS')
    await delay(61500)
    for (const verify of afterTimeout) await verify()
  } finally {
    try { await cleanup(pool, product, baseline) } finally { await cleanup(pool, approval, baseline) }
    assert.equal(issued.size, 0, '仍有本轮单据未清理')
  }
} finally {
  await pool.close()
}
