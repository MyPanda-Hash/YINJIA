import java.sql.*;

/** 与 tools/verify/FourDocAudit.java 一同编译，只读取本机双账套部署计数。 */
class LocalFacts {
    public static void main(String[] args) throws SQLException {
        for (String db : new String[]{"HSDZ_MES", "HSDZ_MES_TEST"}) {
            try (var connection = FourDocAudit.conn(db);
                 var stmt = connection.createStatement();
                 var rows = stmt.executeQuery("""
                     SELECT DB_NAME(), COUNT(*),
                            (SELECT COUNT(*) FROM dbo.yj_panel),
                            (SELECT COUNT(*) FROM dbo.yj_field),
                            (SELECT COUNT(*) FROM dbo.rd_approval)
                     FROM dbo.yj_schema_log
                     """)) {
                if (!rows.next() || !db.equals(rows.getString(1))) throw new SQLException("数据库不符");
                System.out.printf("%s ledger=%d panels=%d fields=%d approvals=%d%n", db,
                        rows.getInt(2), rows.getInt(3), rows.getInt(4), rows.getInt(5));
            }
        }
    }
}
