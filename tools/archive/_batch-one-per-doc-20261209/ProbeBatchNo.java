import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;

/**
 * ProbeBatchNo.java — 只读探针:核对「批次号整单一个 + 撞号闸 + 预告号兜底」用到的 SQL(2026-12-09)
 *
 * 为什么单写一个探针:8090 跑的是**旧 jar**(重启会打断现场用的会话),不能拿它验新后端;
 * 而这批改动里唯一容易写错的就是 SQL(列名 / 反向取流水 / 老号没有 '-')。本探针按
 * PuLabelService.print 与 BatchService.maxIssuedSeq **逐字相同**的语句跑一遍真库。
 *
 * 用法(tools 目录下,与 DbSync 同口径):
 *   set YINJIA_SQL_DB=HSDZ_MES_TEST
 *   set YINJIA_SQL_PASS=***
 *   java -cp lib\mssql-jdbc.jar archive\_batch-one-per-doc-20261209\ProbeBatchNo.java
 */
public class ProbeBatchNo {

    static final String DB = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES_TEST");
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + DB + ";encrypt=false;loginTimeout=10";
    static final String USER = "yinjia";
    static final String PASS = System.getenv("YINJIA_SQL_PASS");
    static int bad = 0;

    static void check(String name, boolean ok, String detail) {
        System.out.println((ok ? "[PASS] " : "[FAIL] ") + name + "  " + detail);
        if (!ok) bad++;
    }

    public static void main(String[] a) throws Exception {
        if (PASS == null || PASS.isBlank()) { System.out.println("RESULT: FAIL-no-password"); return; }
        try (Connection c = DriverManager.getConnection(URL, USER, PASS)) {
            System.out.println("db=" + DB);

            // ---- 0) 取一张存活打印单当样本(号写法两代都有:老 8 位纯日期 / 新 日期-序号) ----
            String liveNo = null;
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT TOP 1 [批次号] FROM bd_pu_label WHERE ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC");
                 ResultSet rs = ps.executeQuery()) {
                if (rs.next()) liveNo = rs.getString(1);
            }
            check("0 live label sample", liveNo != null, "batchNo=" + liveNo);

            if (liveNo != null) {
                // ---- 1) 撞号闸:已用的号必须查得到 ----
                int hit = count(c,
                        "SELECT COUNT(*) FROM (SELECT TOP 1 [单据编号] FROM bd_pu_label"
                                + " WHERE [批次号] = ? AND ISNULL(asp_cancel,'N') <> 'Y') t", liveNo);
                check("1 dup-guard hits used no", hit == 1, "batchNo=" + liveNo + " hits=" + hit);

                // ---- 1b) 撞号闸不得误拦:没人用过的号必须查不到 ----
                int fresh = count(c,
                        "SELECT COUNT(*) FROM (SELECT TOP 1 [单据编号] FROM bd_pu_label"
                                + " WHERE [批次号] = ? AND ISNULL(asp_cancel,'N') <> 'Y') t", "19000101-99");
                check("1b dup-guard lets fresh no", fresh == 0, "batchNo=19000101-99 hits=" + fresh);
            }

            // ---- 2) maxIssuedSeq:解析式能不能把 `yyyyMMdd-NN` 的序号取出来(也证明老号不炸) ----
            int parsed = count(c,
                    "SELECT ISNULL(MAX(CASE WHEN CHARINDEX('-', [批次号]) > 0"
                            + " THEN TRY_CAST(RIGHT([批次号], CHARINDEX('-', REVERSE([批次号])) - 1) AS int) END), -1)"
                            + " FROM (VALUES ('20261209-05'), ('20261209-03'), ('20261130')) v([批次号])", null);
            check("2 seq parses from yyyyMMdd-NN, legacy 8-digit ignored", parsed == 5, "max=" + parsed);

            // ---- 3) 整段 maxIssuedSeq 查询在真表上跑得通(物料/日期取自样本) ----
            String item = null, day = null, no = liveNo;
            if (no != null) {
                int dash = no.lastIndexOf('-');
                day = dash > 0 ? no.substring(0, dash) : no;          // 老号 = 纯日期
                try (PreparedStatement ps = c.prepareStatement(
                        "SELECT TOP 1 l.[物料编码] FROM bd_pu_label h JOIN bl_pu_label l ON l.[单据编号] = h.[单据编号]"
                                + " WHERE h.[批次号] = ? ORDER BY l.id")) {
                    ps.setString(1, no);
                    try (ResultSet rs = ps.executeQuery()) { if (rs.next()) item = rs.getString(1); }
                }
            }
            int issued = -1;
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT ISNULL(MAX(CASE WHEN CHARINDEX('-', h.[批次号]) > 0"
                            + "  THEN TRY_CAST(RIGHT(h.[批次号], CHARINDEX('-', REVERSE(h.[批次号])) - 1) AS int) END), 0)"
                            + " FROM bd_pu_label h JOIN bl_pu_label l ON l.[单据编号] = h.[单据编号]"
                            + " WHERE ISNULL(l.[物料编码], N'') = ? AND h.[批次号] LIKE ?"
                            + "   AND ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'")) {
                ps.setString(1, item == null ? "" : item.trim());
                ps.setString(2, (day == null ? "00000000" : day) + "-%");
                try (ResultSet rs = ps.executeQuery()) { if (rs.next()) issued = rs.getInt(1); }
            }
            check("3 maxIssuedSeq runs on real tables", issued >= 0,
                    "item=" + item + " day=" + day + " issued=" + issued);

            // ---- 4) 号池:表/列名与代码一致 + 预告号公式 max(池, 已发出) + 1 ----
            int cols = count(c,
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID('yj_batch_no_seq')"
                            + " AND name IN ('物料编码','日期','当前流水')", null);
            check("4 pool table has the 3 expected columns", cols == 3, "cols=" + cols);
            Integer pool = null;
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT 当前流水 FROM yj_batch_no_seq WHERE 物料编码 = ? AND 日期 = ?")) {
                ps.setString(1, item == null ? "" : item.trim());
                ps.setString(2, day == null ? "" : day);
                try (ResultSet rs = ps.executeQuery()) { if (rs.next()) pool = rs.getInt(1); }
            }
            int peek = Math.max(pool == null ? 0 : pool, issued) + 1;
            check("5 peek = max(pool, issued) + 1", peek > issued,
                    "pool=" + pool + " issued=" + issued + " peek=" + day + "-" + String.format("%02d", peek));
        }
        System.out.println(bad == 0 ? "RESULT: PASS" : "RESULT: FAIL-" + bad);
    }

    /** 跑一个单值查询(参数可为 null) */
    static int count(Connection c, String sql, String param) throws Exception {
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            if (param != null) ps.setString(1, param);
            try (ResultSet rs = ps.executeQuery()) { return rs.next() ? rs.getInt(1) : -1; }
        }
    }
}
