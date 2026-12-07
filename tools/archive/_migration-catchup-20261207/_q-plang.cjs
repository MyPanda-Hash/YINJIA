const mssql = require('./node_modules/mssql');
const cfg = require('./config.json');
(async () => {
  for (const dbName of ['HSDZ_MES','HSDZ_MES_TEST']) {
    const pool = await mssql.connect({ server: '127.0.0.1', port: 1433, database: dbName, user: 'yinjia', password: 'Yinjia@2026', options: { encrypt: false, trustServerCertificate: true } });
    const q = async (sql) => (await pool.request().query(sql)).recordset;
    console.log(dbName, 'plang cols:', (await q("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.plang') AND name IN ('id','pl_no','pl_xc','asp_cancel')")).map(r=>r.name).join(','));
    console.log(dbName, 'types:', JSON.stringify(await q("SELECT c.name,t.name t FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('dbo.plang') AND c.name IN ('pl_no','pl_xc')")));
    await pool.close();
  }
})().catch(e=>{console.error(e.message);process.exit(1)});
