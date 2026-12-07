const mssql = require('yinjia@2026' === '' ? '' : './node_modules/mssql');
(async () => {
  for (const dbName of ['HSDZ_MES','HSDZ_MES_TEST']) {
    const pool = await mssql.connect({ server: '127.0.0.1', port: 1433, database: dbName, user: 'yinjia', password: 'Yinjia@2026', options: { encrypt: false, trustServerCertificate: true } });
    const r = await pool.request().query("SELECT COL_LENGTH('dbo.qc_asm_insp_detail',N'检验结果') a, COL_LENGTH('dbo.qc_asm_insp_detail',N'实测数值') b, COL_LENGTH('dbo.qc_proc_insp_detail',N'检验结果') c");
    console.log(dbName, r.recordset[0]);
    await pool.close();
  }
})().catch(e=>{console.error(e.message);process.exit(1)});
