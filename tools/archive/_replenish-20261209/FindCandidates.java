import java.sql.*;

/** 找补工单候选(2026-12-09):需求 > 已审核入库、有已审入库单、无未审入库单、无存活补工单。 */
public class FindCandidates {
    public static void main(String[] a) throws Exception {
        String db = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES_TEST");
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("== " + db);
            String sql = "SELECT TOP 20 p.id, p.pl_no, p.pl_xc, p.dm, p.mc,"
                    + " ISNULL(p.xq_sl,0) xq, ISNULL(p.pl_sl,0) pl, ISNULL(p.rk_sl,0) rk, ISNULL(p.ja,'N') ja,"
                    + " (SELECT COUNT(*) FROM bd_finish_in f LEFT JOIN yj_doc_status s"
                    + "    ON s.panel_code='FINISH_IN' AND s.doc_no=f.[单据编号]"
                    + "    WHERE f.[加工单号]=p.pl_no AND ISNULL(f.[工单行号],0)=ISNULL(p.pl_xc,0)"
                    + "      AND ISNULL(f.asp_cancel,'N')<>'Y' AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y') audited,"
                    + " (SELECT COUNT(*) FROM bd_finish_in f LEFT JOIN yj_doc_status s"
                    + "    ON s.panel_code='FINISH_IN' AND s.doc_no=f.[单据编号]"
                    + "    WHERE f.[加工单号]=p.pl_no AND ISNULL(f.[工单行号],0)=ISNULL(p.pl_xc,0)"
                    + "      AND ISNULL(f.asp_cancel,'N')<>'Y' AND ISNULL(s.shr,'')='' AND ISNULL(s.canceled,'N')<>'Y') open_fin,"
                    + " (SELECT COUNT(*) FROM plang rc WHERE ISNULL(rc.[是否补工单],'N')='Y'"
                    + "    AND rc.[补工单来源行id]=p.id AND ISNULL(rc.asp_cancel,'N')<>'Y') rep"
                    + " FROM plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y'"
                    + "   AND ISNULL(p.xq_sl,0) > ISNULL(p.rk_sl,0)"
                    + " ORDER BY audited DESC, open_fin ASC, p.id DESC";
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
                while (rs.next()) {
                    System.out.printf("id=%d %s#%d dm=%s mc=%s xq=%s pl=%s rk=%s ja=%s audited=%d open=%d rep=%d%n",
                            rs.getLong("id"), rs.getString("pl_no"), rs.getInt("pl_xc"), rs.getString("dm"),
                            rs.getString("mc"), rs.getDouble("xq"), rs.getDouble("pl"), rs.getDouble("rk"),
                            rs.getString("ja"), rs.getInt("audited"), rs.getInt("open_fin"), rs.getInt("rep"));
                }
            }
        }
    }
}
