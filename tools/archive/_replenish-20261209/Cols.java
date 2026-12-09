import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;

/** 打印三张表的列到 cols.txt(UTF-8,避免控制台乱码)。 */
public class Cols {
    public static void main(String[] a) throws Exception {
        String db = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES_TEST");
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false";
        StringBuilder sb = new StringBuilder();
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            for (String t : new String[]{"bd_finish_in", "bl_finish_in", "yj_doc_status"}) {
                sb.append("== ").append(t).append('\n');
                try (PreparedStatement ps = c.prepareStatement(
                        "SELECT c.name, ty.name AS typ, c.max_length, c.is_nullable, c.is_identity"
                                + " FROM sys.columns c JOIN sys.types ty ON ty.user_type_id=c.user_type_id"
                                + " WHERE c.object_id=OBJECT_ID('dbo.'+?) ORDER BY c.column_id")) {
                    ps.setString(1, t);
                    try (ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) {
                            sb.append(rs.getString(1)).append(" | ").append(rs.getString(2))
                                    .append("(").append(rs.getInt(3)).append(")")
                                    .append(rs.getBoolean(4) ? " NULL" : " NOT NULL")
                                    .append(rs.getBoolean(5) ? " IDENTITY" : "").append('\n');
                        }
                    }
                }
            }
        }
        Files.writeString(Path.of(a.length > 0 ? a[0] : "cols.txt"), sb.toString(), StandardCharsets.UTF_8);
    }
}
