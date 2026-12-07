const mssql = require('./node_modules/mssql');
(async () => {
  const pool = await mssql.connect({ server: '127.0.0.1', port: 1433, database: 'HSDZ_MES_TEST', user: 'yinjia', password: 'Yinjia@2026', options: { encrypt: false, trustServerCertificate: true } });
  const r = await pool.request().query("SELECT TOP 8 [供应商编码], [供应商], COUNT(*) n FROM bd_pu_order WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY [供应商编码],[供应商] ORDER BY n DESC");
  console.log(r.recordset);
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
