import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;

/** 从 tools 目录和 verify/FourDocAudit.java 一起编译，仅检查开发机两库本次新增迁移。 */
class LocalReleaseCheck {
    public static void main(String[] args) throws Exception {
        for (String db : new String[]{"HSDZ_MES", "HSDZ_MES_TEST"}) {
            try (var c = FourDocAudit.conn(db);
                 var lookup = c.prepareStatement("SELECT content_hash FROM yj_schema_log WHERE script_name=?");
                 var stmt = c.createStatement()) {
                if (!db.equals(c.getCatalog())) throw new AssertionError(db);
                for (String file : new String[]{"migrate-mobile-pages-20261222.sql", "migrate-other-pick-20261222.sql"}) {
                    lookup.setString(1, file);
                    var bytes = Files.readAllBytes(Path.of(file));
                    String sha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
                    try (var rs = lookup.executeQuery()) {
                        if (!rs.next() || !sha.equals(rs.getString(1)) || rs.next()) throw new AssertionError(db+" "+file);
                    }
                }
                try (var rs = stmt.executeQuery("""
                        SELECT COUNT(*), COUNT(ep.minor_id), COUNT(DISTINCT c.object_id)
                        FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id
                        LEFT JOIN sys.extended_properties ep ON ep.class=1 AND ep.major_id=c.object_id
                            AND ep.minor_id=c.column_id AND ep.name=N'MS_Description'
                        WHERE t.name IN ('bd_other_pick','bl_other_pick','wo_other_pick_issue')
                        """)) {
                    if (!rs.next() || rs.getInt(1)!=35 || rs.getInt(2)!=35 || rs.getInt(3)!=3)
                        throw new AssertionError(db+" other pick schema");
                }
                System.out.println(db+" SQL 2/2 TABLES 3/3 COLUMN NOTES 35/35");
            }
        }
    }
}
