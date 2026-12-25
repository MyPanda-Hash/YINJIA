// 仅限本机 YJ_TEST。注入 YINJIA_SQL_PASS 后不带参数运行，只读核对本轮界面探针。
// 确认两个单号且已关闭表单后，传 --clean 产品信息表单号 立项申请单号，整批校验、清理并复核。
import assert from 'node:assert/strict'
import sql from '../../../deploy/node_modules/mssql/index.js'

const tag = 'RD-EDIT-UI-1223-1311'
const baseline = 166808 // 造单前在本机测试库核对的号池最大 id，两个表均未命中此标记
const poolIds = [167980, 167981] // 造单后按标记复核的两条号池记录
const args = process.argv.slice(2)
const clean = args.length > 0
if (clean) {
  assert.equal(args.length, 3)
  assert.equal(args[0], '--clean')
  assert.deepEqual(args.slice(1), ['PI-2026-12-0010', 'LXA-2026-12-0002'])
}
const schema = [
  ['RD_PROD_INFO', 'rd_prod_info_head', 'rd_prod_info_detail', '(产品编号=@tag OR 产品名称=@tag)'],
  ['RD_APPROVAL', 'rd_approval', 'rd_approval_detail', '立项背景=@tag'],
]
assert.ok(process.env.YINJIA_SQL_PASS)
const pool = await sql.connect({
  server: '127.0.0.1', port: 1433, database: 'HSDZ_MES_TEST', user: 'yinjia',
  password: process.env.YINJIA_SQL_PASS, options: { encrypt: false, trustServerCertificate: true },
})
try {
  const request = pool.request().input('tag', tag).input('baseline', sql.BigInt, baseline)
  const queries = schema.map(([panel, head, line, match], i) => {
    if (clean) request.input('no' + i, args[i + 1])
    const no = '@no' + i
    const key = `panel_code=N'${panel}' AND doc_no=${no}`
    const trail = `panel_code=N'${panel}' AND form_no=${no}`
    if (!clean) return `
      SELECT N'${panel}' panel, h.单据编号 docNo, h.asp_user1 creator, h.asp_time1 created,
        n.id poolID, l.revision, l.editor, s.pending, s.saved, s.canceled
      FROM dbo.${head} h
      LEFT JOIN dbo.s_allno n ON n.dh=h.单据编号
      LEFT JOIN dbo.yj_doc_edit_lease l ON l.panel_code=N'${panel}' AND l.doc_no=h.单据编号
      LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'${panel}' AND s.doc_no=h.单据编号
      WHERE ${match};`
    return `
      IF (SELECT COUNT(*) FROM dbo.${head} WITH (UPDLOCK,HOLDLOCK)
          WHERE 单据编号=${no} AND ${match} AND asp_user1='admin')<>1
        OR (SELECT COUNT(*) FROM dbo.s_allno WITH (UPDLOCK,HOLDLOCK)
          WHERE dh=${no} AND id=@pool${i} AND id>@baseline AND asp_user1='admin')<>1
        OR EXISTS(SELECT 1 FROM dbo.yj_attachment WHERE ${key})
        OR EXISTS(SELECT 1 FROM dbo.yj_form_approval WHERE ${trail})
        OR EXISTS(SELECT 1 FROM dbo.yj_doc_status WHERE ${key} AND (pending='Y' OR shr IS NOT NULL OR archived='Y'))
        THROW 51001,N'仅清理本轮 admin 新建且未送审、无附件的指定测试单',1;
      DELETE FROM dbo.${line} WHERE 单据编号=${no};
      DELETE FROM dbo.yj_doc_status WHERE ${key};
      DELETE FROM dbo.yj_doc_edit_lease WHERE ${key};
      DELETE FROM dbo.${head} WHERE 单据编号=${no} AND ${match} AND asp_user1='admin';
      DELETE FROM dbo.s_allno WHERE dh=${no} AND id=@pool${i} AND id>@baseline AND asp_user1='admin';
      SELECT ${no} docNo,
        (SELECT COUNT(*) FROM dbo.${head} WHERE 单据编号=${no}) heads,
        (SELECT COUNT(*) FROM dbo.${line} WHERE 单据编号=${no}) lines,
        (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE ${key}) statuses,
        (SELECT COUNT(*) FROM dbo.yj_doc_edit_lease WHERE ${key}) locks,
        (SELECT COUNT(*) FROM dbo.yj_form_approval WHERE ${trail}) trail,
        (SELECT COUNT(*) FROM dbo.s_allno WHERE dh=${no}) numbers;`
  })
  if (clean) poolIds.forEach((id, i) => request.input('pool' + i, sql.BigInt, id))
  const { recordsets } = await request.query(`
    SET XACT_ABORT ON;
    IF DB_NAME()<>N'HSDZ_MES_TEST' THROW 51000,N'仅允许本机测试账套',1;
    ${clean ? 'BEGIN TRAN;' : ''}
    ${queries.join('\n')}
    ${clean ? 'COMMIT;' : ''}`)
  console.log(clean ? '清理后残留' : '只读核对', recordsets)
  if (clean) for (const [{ docNo, ...counts }] of recordsets) {
    assert.ok(Object.values(counts).every(x => x === 0), docNo)
  }
} finally {
  await pool.close()
}
