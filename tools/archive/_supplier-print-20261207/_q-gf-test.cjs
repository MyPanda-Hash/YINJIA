const mssql = require('./node_modules/mssql');
(async () => {
  const pool = await mssql.connect({ server: '127.0.0.1', port: 1433, database: 'HSDZ_MES_TEST', user: 'yinjia', password: 'Yinjia@2026', options: { encrypt: false, trustServerCertificate: true } });
  const r = await pool.request().query("SELECT TOP 5 [dm],[mc] FROM dm_gf ORDER BY [dm]");
  console.log(r.recordset);
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
