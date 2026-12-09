import java.sql.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

/** 查补工单验收结果:原单 ja/入库、补产单三列/数量、补产合计。 */
public class Check {
    public static void main(String[] a) throws Exception {
        String db = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES_TEST");
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false";
        StringBuilder sb = new StringBuilder("== " + db + "\n");
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT id, pl_no, pl_xc, ISNULL(xq_sl,0) xq, ISNULL(pl_sl,0) pl, ISNULL(rk_sl,0) rk,"
                            + " ISNULL(ja,'N') ja, ISNULL([是否补工单],'N') rep, ISNULL([补工单来源工单号],'') src,"
                            + " ISNULL([补工单来源行id],0) srcid, ISNULL([工艺路线],'') route"
                            + " FROM plang WHERE id=5232 OR [补工单来源行id]=5232 ORDER BY id")) {
                while (rs.next()) {
                    sb.append(String.format("id=%d %s#%d xq=%s pl=%s rk=%s ja=%s rep=%s src=%s srcid=%d route=%s%n",
                            rs.getLong("id"), rs.getString("pl_no"), rs.getInt("pl_xc"),
                            rs.getDouble("xq"), rs.getDouble("pl"), rs.getDouble("rk"), rs.getString("ja"),
                            rs.getString("rep"), rs.getString("src"), rs.getLong("srcid"), rs.getString("route")));
                }
            }
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT ISNULL(SUM(pl_sl),0) FROM plang rc WHERE ISNULL(rc.[是否补工单],'N')='Y'"
                            + " AND rc.[补工单来源行id]=5232 AND ISNULL(rc.asp_cancel,'N')<>'Y'")) {
                rs.next();
                sb.append("补产合计 = ").append(rs.getDouble(1)).append('\n');
            }
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT COUNT(*) FROM wo_process_line WHERE 工单号='GD-2026-12-0018' AND ISNULL(asp_cancel,'N')<>'Y'")) {
                rs.next();
                sb.append("新单工序台账 = ").append(rs.getInt(1)).append(" 道\n");
            }
        }
        Files.writeString(Path.of(a.length > 0 ? a[0] : "check.txt"), sb.toString(), StandardCharsets.UTF_8);
    }
}
