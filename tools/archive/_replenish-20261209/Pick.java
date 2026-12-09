import java.sql.*;

/** 找一个可造数的工单行:有已审核工艺路线、无 FINISH_IN 单据、需求>0。 */
public class Pick {
    public static void main(String[] a) throws Exception {
        String db = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES_TEST");
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            String sql = "SELECT TOP 10 p.id, p.pl_no, p.pl_xc, p.dm, p.mc, p.jldw, p.khdm,"
                    + " ISNULL(p.xq_sl,0) xq, ISNULL(p.pl_sl,0) pl, ISNULL(p.rk_sl,0) rk,"
                    + " ISNULL(p.[工艺路线],'') route, ISNULL(p.[批次号],'') batch,"
                    + " (SELECT COUNT(*) FROM bd_finish_in f WHERE f.[加工单号]=p.pl_no"
                    + "   AND ISNULL(f.[工单行号],0)=ISNULL(p.pl_xc,0) AND ISNULL(f.asp_cancel,'N')<>'Y') fins,"
                    + " (SELECT COUNT(*) FROM yj_doc_status s WHERE s.panel_code='ROUTE' AND s.doc_no=p.[工艺路线]"
                    + "   AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y') route_ok,"
                    + " (SELECT COUNT(*) FROM wo_process_line w WHERE w.工单号=p.pl_no AND ISNULL(w.asp_cancel,'N')<>'Y') ledger"
                    + " FROM plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.xq_sl,0)>0"
                    + "   AND ISNULL(p.[工艺路线],'')<>'' ORDER BY p.id DESC";
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
                while (rs.next()) {
                    System.out.printf("id=%d %s#%d dm=%s jldw=%s khdm=%s xq=%s pl=%s rk=%s route=%s ok=%d fins=%d ledger=%d batch=%s%n",
                            rs.getLong("id"), rs.getString("pl_no"), rs.getInt("pl_xc"), rs.getString("dm"),
                            rs.getString("jldw"), rs.getString("khdm"), rs.getDouble("xq"), rs.getDouble("pl"),
                            rs.getDouble("rk"), rs.getString("route"), rs.getInt("route_ok"), rs.getInt("fins"),
                            rs.getInt("ledger"), rs.getString("batch"));
                }
            }
        }
    }
}
