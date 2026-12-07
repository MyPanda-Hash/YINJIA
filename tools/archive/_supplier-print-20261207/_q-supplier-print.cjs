const mssql = require('./node_modules/mssql');
(async () => {
  const cfg = require('./config.json');
  const db = cfg.database;
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const q = async (sql) => { const r = await pool.request().query(sql); return r.recordset; };
  console.log('--- yj_supplier_account columns ---');
  console.log((await q("SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='yj_supplier_account' ORDER BY ORDINAL_POSITION")).map(r=>r.COLUMN_NAME+':'+r.DATA_TYPE).join(', '));
  console.log('--- bl_pu_order gift-ish columns ---');
  console.log((await q("SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='bl_pu_order' AND (COLUMN_NAME LIKE '%赠%' OR COLUMN_NAME LIKE '%行号%' OR COLUMN_NAME LIKE '%数量%' OR COLUMN_NAME LIKE '%源%') ORDER BY ORDINAL_POSITION")).map(r=>r.COLUMN_NAME+':'+r.DATA_TYPE).join(', '));
  console.log('--- bd_pu_order date/close columns ---');
  console.log((await q("SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='bd_pu_order' AND (COLUMN_NAME LIKE '%日期%' OR COLUMN_NAME LIKE '%关闭%' OR COLUMN_NAME LIKE '%供应商%' OR COLUMN_NAME LIKE '%状态%') ORDER BY ORDINAL_POSITION")).map(r=>r.COLUMN_NAME+':'+r.DATA_TYPE).join(', '));
  console.log('--- sample gift rows bl_pu_order ---');
  console.log(JSON.stringify((await q("SELECT TOP 10 id,[单据编号],[行号],[物料编码],[数量],[单价],[是否赠品] FROM bl_pu_order WHERE ISNULL([是否赠品],'') <> '' AND ISNULL([是否赠品],'') <> '否'")).slice(0,10)));
  console.log('--- supplier accounts ---');
  console.log(JSON.stringify(await q("SELECT TOP 10 id, username, supplier_code, enabled FROM yj_supplier_account")));
  await pool.close();
})().catch(e=>{console.error(e);process.exit(1)});
