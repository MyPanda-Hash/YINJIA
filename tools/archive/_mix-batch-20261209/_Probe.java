import java.sql.*;

/** 只读探针:混料批次改造前的现场结构与数据(两个账套都跑)。 */
public class _Probe {
    static final String[][] DBS = {{"HSDZ_MES", ""}, {"HSDZ_MES_TEST", ""}};

    public static void main(String[] a) throws Exception {
        for (String[] db : DBS) {
            String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db[0] + ";encrypt=false;loginTimeout=10";
            try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
                System.out.println("=== " + db[0] + " ===");
                System.out.println("-- wo_mixing_list columns --");
                cols(c, "wo_mixing_list");
                System.out.println("-- plang 混料/配方 columns --");
                q(c, "SELECT name, TYPE_NAME(user_type_id) t FROM sys.columns WHERE object_id=OBJECT_ID('dbo.plang') AND (name LIKE N'%混料%' OR name LIKE N'%配方%' OR name IN (N'pl_sl',N'pl_no',N'pl_xc',N'dm',N'mc',N'scx')) ORDER BY column_id");
                System.out.println("-- bs_mix_bom columns --");
                q(c, "SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.bs_mix_bom') AND name IN (N'产品编号',N'版本号',N'超额数量',N'理论最高灌料重量g',N'单支含量g',N'添加比例') ORDER BY name");
                System.out.println("-- 混料记录 标记分布 --");
                q(c, "SELECT 标记, COUNT(*) AS 行数, COUNT(DISTINCT 单据编号) AS 单数 FROM dbo.wo_mixing_list GROUP BY 标记");
                System.out.println("-- 最近 8 行 --");
                q(c, "SELECT TOP 8 id, 单据编号, 工单号, 工单行号, 物料编号, 物料批次, 计划用量, 实际用量, 标记 FROM dbo.wo_mixing_list ORDER BY id DESC");
                System.out.println("-- 半成品件 --");
                q(c, "SELECT COUNT(*) AS 件数 FROM dbo.wo_semi_print");
            }
        }
    }

    static void cols(Connection c, String t) throws Exception {
        q(c, "SELECT c.name, TYPE_NAME(c.user_type_id) AS t, c.max_length, c.is_nullable FROM sys.columns c WHERE c.object_id=OBJECT_ID('dbo." + t + "') ORDER BY c.column_id");
    }

    static void q(Connection c, String sql) throws Exception {
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            StringBuilder head = new StringBuilder("  ");
            for (int i = 1; i <= m.getColumnCount(); i++) head.append(m.getColumnLabel(i)).append(" | ");
            System.out.println(head);
            int n = 0;
            while (r.next() && n++ < 40) {
                StringBuilder line = new StringBuilder("  ");
                for (int i = 1; i <= m.getColumnCount(); i++) line.append(r.getString(i)).append(" | ");
                System.out.println(line);
            }
        }
    }
}
