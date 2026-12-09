import java.sql.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

/** 对照两库:GD-2026-12-0017#1 的 ja/rk + 最近「结案」留痕。 */
public class Both {
    public static void main(String[] a) throws Exception {
        StringBuilder sb = new StringBuilder();
        for (String db : new String[]{"HSDZ_MES", "HSDZ_MES_TEST"}) {
            String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false";
            sb.append("== ").append(db).append('\n');
            try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
                try (PreparedStatement ps = c.prepareStatement(
                        "SELECT id, ISNULL(xq_sl,0), ISNULL(pl_sl,0), ISNULL(rk_sl,0), ISNULL(ja,'N'),"
                                + " ISNULL([是否补工单],'N'), ISNULL([补工单来源行id],0)"
                                + " FROM plang WHERE pl_no='GD-2026-12-0017'")) {
                    try (ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) {
                            sb.append(String.format("  id=%d xq=%s pl=%s rk=%s ja=%s rep=%s srcid=%d%n",
                                    rs.getLong(1), rs.getDouble(2), rs.getDouble(3), rs.getDouble(4),
                                    rs.getString(5), rs.getString(6), rs.getLong(7)));
                        }
                    }
                }
                try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                        "SELECT TOP 5 doc_no, action_name, CONVERT(varchar(19), created_at, 120)"
                                + " FROM yj_usage_log WHERE action_name LIKE N'%结案%' ORDER BY id DESC")) {
                    while (rs.next()) {
                        sb.append("  log ").append(rs.getString(1)).append(" | ").append(rs.getString(2))
                                .append(" | ").append(rs.getString(3)).append('\n');
                    }
                }
            }
        }
        Files.writeString(Path.of("both.txt"), sb.toString(), StandardCharsets.UTF_8);
    }
}
