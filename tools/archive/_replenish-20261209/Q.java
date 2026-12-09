import java.sql.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

/** 直接跑 PlangClose.closed 同款表达式,核对 5232 的 closed/补产子查询。 */
public class Q {
    public static void main(String[] a) throws Exception {
        String db = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES_TEST");
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false";
        StringBuilder sb = new StringBuilder("== " + db + "\n");
        String rep = "(SELECT ISNULL(SUM(rc.pl_sl),0) FROM dbo.plang rc WHERE ISNULL(rc.[是否补工单],N'N')=N'Y'"
                + " AND rc.[补工单来源行id]=p.id AND ISNULL(rc.asp_cancel,'N')<>'Y')";
        String closed = "(ISNULL(p.ja,'N') IN (N'T',N'Y') AND ((ISNULL(p.pl_sl,0)>0 AND ISNULL(p.rk_sl,0) + " + rep
                + " >= ISNULL(p.pl_sl,0)) OR p.pl_no LIKE N'GD2608%'))";
        String sql = "SELECT p.id, p.pl_no, p.pl_xc, ISNULL(p.ja,'N') ja, ISNULL(p.pl_sl,0) pl, ISNULL(p.rk_sl,0) rk,"
                + " (SELECT ISNULL(SUM(rc.pl_sl),0) FROM dbo.plang rc WHERE ISNULL(rc.[是否补工单],N'N')=N'Y'"
                + "   AND rc.[补工单来源行id]=p.id AND ISNULL(rc.asp_cancel,'N')<>'Y') rep,"
                + " CASE WHEN " + closed + " THEN N'Y' ELSE N'N' END AS closed"
                + " FROM dbo.plang p WHERE p.id IN (5232,5233)";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
             Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            while (rs.next()) {
                sb.append(String.format("id=%d %s#%d ja=%s pl=%s rk=%s rep=%s closed=%s%n",
                        rs.getLong(1), rs.getString(2), rs.getInt(3), rs.getString(4), rs.getDouble(5),
                        rs.getDouble(6), rs.getDouble(7), rs.getString(8)));
            }
        }
        Files.writeString(Path.of("q.txt"), sb.toString(), StandardCharsets.UTF_8);
    }
}
