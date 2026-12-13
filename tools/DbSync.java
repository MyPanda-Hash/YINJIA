import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.SQLWarning;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * YINJIA-MES 数据库增量同步(配合 git pull 使用,见 pull-sync.bat)。
 * 按清单 db-migrations.txt 的顺序,把「新增」的脚本执行到 HSDZ_MES,
 * 并在 yj_schema_log 记录脚本名 + 内容 SHA-256,下次未变化的直接跳过。
 *
 * <p><b>2026-12-10 起的安全默认(事故后加):内容变了的脚本**默认不再重跑**,只报警并跳过。</b>
 * 背景:2026-12-09 13:32 服务器上跑了 `DbSync`(sync),它把 16 条基础脚本判成"内容变了"后全部重放 ——
 * 其中 `migrate-org-admin.sql` 的两行无条件 UPDATE 把 55 个账号的角色刷成「普通用户」,
 * `_bs_part3_data.sql` 又灌了 208 行演示数据,`i18n-fix-refkey.sql` 把翻译表 DELETE 重建。
 * 见 deploy/部署台账.md #129/#135 与 tools/archive/_user-roles-restore-20261209/。
 * 现在:**新增**才自动执行;**内容变了**一律跳过并在末尾汇总,要重跑必须显式
 * `--replay-changed`(而且生产库还要再加 `--force-prod`),或者 `run <脚本名>` 单条执行。</p>
 *
 * 用法(在 tools 目录下):
 *   java -cp <mssql-jdbc.jar> DbSync.java                  增量同步(默认:只跑新增,变更跳过)
 *   java -cp <mssql-jdbc.jar> DbSync.java --dry-run        只报告会跑什么,不动库
 *   java -cp <mssql-jdbc.jar> DbSync.java status           只读体检:新增/变更/一致 三类清单
 *   java -cp <mssql-jdbc.jar> DbSync.java baseline         仅把清单中的脚本登记为已执行(不动数据、刷新哈希)
 *   java -cp <mssql-jdbc.jar> DbSync.java run <脚本名>      无视记录强制执行指定脚本(并记录)
 *   java -cp <mssql-jdbc.jar> DbSync.java --replay-changed [--force-prod]
 *                                                        明确重放"内容变了"的脚本(生产库需 --force-prod)
 * 连接:默认 yinjia/Yinjia@2026@127.0.0.1:1433;密码可用环境变量 YINJIA_SQL_PASS 覆盖;
 *      目标库用 YINJIA_SQL_DB 覆盖(默认 HSDZ_MES)。
 *
 * 注意:脚本按批(GO)自动提交,中途失败可能部分生效——此时不写记录,修复后重跑即可(脚本幂等)。
 */
public class DbSync {
    /** SQL Server 提示类消息码(0=PRINT,5701=库上下文,5703/5704=语言,15477=sp_rename 注意事项,
     *  8153=聚合/SET 操作忽略 NULL 的信息性警告——SQL Server 自己都只发警告不中断,脚本自检把关结果),不算错误。
     *
     *  <p>50000 = {@code RAISERROR(..., severity &lt;= 10)} 的消息号。2026-10-15 补:
     *  若干迁移用「RAISERROR + severity 10」打印自检结果(因为 DbSync 不显示 PRINT —— 见
     *  migrate-rd-progress-singledoc.sql 头注),而 severity 10 的信息级消息经 JDBC 回报时
     *  错误码恒为 50000。不列入白名单则**本该成功的迁移会被判 FAIL 且不写 yj_schema_log**,
     *  表现为"每次同步都在同一条上失败、队列卡死"(实测 migrate-rd-progress-singledoc.sql:
     *  3 批全生效、config={"singleDoc":true},却零记录)。
     *  ⚠ 只有 severity ≤10 才映射到 50000;RAISERROR(...,16,..) 仍走 SQLException 真失败路径,
     *  失败自检不受本白名单影响。 */
    static final java.util.Set<Integer> INFO_CODES = java.util.Set.of(0, 5701, 5703, 5704, 15477, 8153, 50000);

    /**
     * 目标库可用环境变量 YINJIA_SQL_DB 覆盖(默认 HSDZ_MES)。
     * 用途:① 在测试库/一次性克隆库上演练整条迁移链,不碰生产库;
     *      ② 服务器侧要对测试账套 HSDZ_MES_TEST 补迁移时,不必改代码。
     */
    static final String DB = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + DB + ";encrypt=false;loginTimeout=10";
    static final String USER = "yinjia";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    /**
     * 批量重放闸门(2026-12-09 事故后加)。
     *
     * <p>sync 模式对「记账哈希≠当前文件」的脚本会**逐条重放**。本仓库存量有 680 条这样的脚本
     * (历史脚本在跑过之后又被改过字节),其中 16 个含 `DROP TABLE` 在册表 —— 裸跑一次 sync
     * 等于把整条历史迁移链重放一遍。2026-12-09 13:32 就是这么出了事:生产服务器上有人跑了一次裸
     * sync,重放到 `migrate-approval-flow.sql` 时它的**无条件 `DROP TABLE yj_form_approval`**
     * 把正式库 5608 行 / 测试库 5611 行审批留痕删光,重建出来的表还是旧结构(没有 `self_audit`),
     * 后端所有审批动作直接 207 报错。
     *
     * <p>闸门口径:**一次要跑超过 BULK_LIMIT 条就默认拒绝**(真实增量一般只有几条到十几条)。
     * 部署链 `deploy-incremental.bat` 是「先 run 榜单脚本 → 再 baseline → 最后裸 sync 必须空转」,
     * baseline 之后本闸门天然不触发,所以它只拦"手工整链重放"这一种误操作。
     * 确实要整体重放时显式设 {@code YINJIA_DBSYNC_ALLOW_BULK=1}。
     */
    static final int BULK_LIMIT = Integer.getInteger("dbsync.bulk.limit",
            Integer.parseInt(System.getenv().getOrDefault("YINJIA_DBSYNC_BULK_LIMIT", "20")));
    static final boolean ALLOW_BULK = "1".equals(System.getenv().getOrDefault("YINJIA_DBSYNC_ALLOW_BULK", "0"));

    public static void main(String[] args) throws Exception {
        List<String> argv = new ArrayList<>(java.util.Arrays.asList(args));
        boolean replayChanged = argv.remove("--replay-changed");
        boolean forceProd = argv.remove("--force-prod");
        boolean dryRun = argv.remove("--dry-run");
        String mode = argv.isEmpty() ? "sync" : argv.get(0);
        boolean isProd = "HSDZ_MES".equalsIgnoreCase(DB);

        Path base = Path.of(System.getProperty("user.dir"));
        Path manifest = base.resolve("db-migrations.txt");
        if (!Files.exists(manifest)) {
            System.err.println("[FATAL] 未找到清单 db-migrations.txt(应在 tools 目录下运行): " + manifest);
            System.exit(2);
        }
        List<String> scripts = readManifest(manifest);

        // 部署限制(2026-12-10):生产库禁止"顺手重放历史脚本" —— 必须额外显式确认
        if (replayChanged && isProd && !forceProd) {
            System.err.println("[FATAL] 目标库是生产库 " + DB + ",`--replay-changed` 默认被拒。");
            System.err.println("        重放历史脚本 = 用旧脚本覆盖现场配置(2026-12-09 13:32 事故就是这么丢的:角色被刷成普通用户)。");
            System.err.println("        确需重放请先确认影响面,再加 `--force-prod`;单条用 `DbSync run <脚本>` 更稳。");
            System.exit(4);
        }

        try (Connection c = DriverManager.getConnection(URL, USER, PASS)) {
            System.out.println("[connected] " + c.getMetaData().getDatabaseProductName()
                    + " @ " + c.getCatalog() + " as " + c.getMetaData().getUserName()
                    + (isProd ? "  [PROD]" : ""));
            ensureLogTable(c);

            if (mode.equals("baseline")) {
                int marked = 0;
                for (String s : scripts) {
                    Path f = base.resolve(s);
                    if (!Files.exists(f)) { System.err.println("[缺失] " + s); continue; }
                    if (markApplied(c, s, sha256(f))) marked++;
                }
                System.out.println("=== baseline 完成: 新标记 " + marked + " 个脚本(数据库未改动)===");
                System.exit(0);
            }

            if (mode.equals("run")) {
                if (argv.size() < 2) { System.err.println("用法: DbSync run <脚本名>"); System.exit(2); }
                String s = argv.get(1);
                Path f = base.resolve(s);
                if (!Files.exists(f)) { System.err.println("[FATAL] 脚本不存在: " + f); System.exit(2); }
                checkTargetDb(f, s);
                if (dryRun) { System.out.println("[dry-run] 将执行(强制): " + s); System.exit(0); }
                boolean ok = runFile(c, f);
                if (ok) markApplied(c, s, sha256(f));
                System.exit(ok ? 0 : 1);
            }

            if (mode.equals("status")) {
                int fresh = 0, same = 0, changed = 0, missing = 0;
                for (String s : scripts) {
                    Path f = base.resolve(s);
                    if (!Files.exists(f)) { System.out.println("[缺失] " + s); missing++; continue; }
                    String hash = sha256(f);
                    String logged = loggedHash(c, s);
                    if (logged == null) { System.out.println("[新增] " + s); fresh++; }
                    else if (logged.equals(hash)) { same++; }
                    else { System.out.println("[变更] " + s + "  ← 默认不会自动重跑"); changed++; }
                }
                System.out.println("=== status: 新增 " + fresh + ", 一致 " + same + ", 变更 " + changed
                        + ", 缺失 " + missing + " (共 " + scripts.size() + ") ===");
                System.exit(0);
            }

            if (!mode.equals("sync")) { System.err.println("[FATAL] 未知模式: " + mode); System.exit(2); }

            // ---- 批量重放闸门(见 BULK_LIMIT 注释):先算清「这次要动几条」再决定跑不跑 ----
            List<String> todo = new ArrayList<>();
            int aligned = 0;
            for (String s : scripts) {
                Path f = base.resolve(s);
                if (!Files.exists(f)) continue;              // 缺文件由下面主循环报 [缺失] 并中止
                String logged = loggedHash(c, s);
                if (logged != null && logged.equals(sha256(f))) { aligned++; continue; }
                todo.add(logged == null ? "[新增] " + s : "[变更] " + s);
            }
            System.out.println("=== 计划执行 " + todo.size() + " 条,已对齐跳过 " + aligned + " 条 ===");
            if (todo.size() > BULK_LIMIT && !ALLOW_BULK) {
                System.err.println("[拒绝] 这次 sync 要重放 " + todo.size() + " 条脚本,超过上限 " + BULK_LIMIT + " 条。");
                System.err.println("       链上脚本跑过之后被改过字节就会记成「变更」而重放;其中 16 个脚本含");
                System.err.println("       DROP TABLE 在册表(审批留痕/检验单/出入库/工艺路线…),整链重放 = 删业务数据。");
                System.err.println("       2026-12-09 事故即此:见 tools/archive/_approval-trail-recover-20261209/README.md");
                for (int i = 0; i < Math.min(30, todo.size()); i++) System.err.println("         " + todo.get(i));
                if (todo.size() > 30) System.err.println("         …共 " + todo.size() + " 条");
                System.err.println("       正确做法:① 只跑要跑的那几条 → `DbSync.java run <脚本名>`;");
                System.err.println("                 ② 只想把哈希对齐、不动数据 → `DbSync.java baseline`;");
                System.err.println("                 ③ 确要认真整体重放 → 设 YINJIA_DBSYNC_ALLOW_BULK=1 再跑(先备份)。");
                System.exit(4);
            }

            int ran = 0, skipped = 0, failed = 0;
            List<String> changedSkipped = new ArrayList<>();
            for (String s : scripts) {
                Path f = base.resolve(s);
                if (!Files.exists(f)) { System.err.println("[缺失] " + s); failed++; break; }
                String hash = sha256(f);
                String logged = loggedHash(c, s);
                if (logged != null && logged.equals(hash)) { skipped++; continue; }
                if (logged != null && !replayChanged) {
                    // 内容变了但没被授权重放 —— 跳过(这是 2026-12-09 事故的修复:默认绝不重放历史脚本)
                    changedSkipped.add(s);
                    System.out.println("[变更-跳过] " + s + " (内容与上次执行时不同;默认不重跑)");
                    continue;
                }
                System.out.println(logged == null
                        ? "[新增] " + s
                        : "[变更-重放] " + s + "(已显式授权 --replay-changed)");
                checkTargetDb(f, s);
                if (dryRun) { ran++; continue; }
                if (runFile(c, f)) { markApplied(c, s, hash); ran++; }
                else { System.err.println("[SQL FAIL] " + s + " — 中止,后续脚本未执行"); failed++; break; }
            }
            System.out.println("=== 同步完成: 执行 " + ran + ", 跳过 " + skipped
                    + ", 变更未执行 " + changedSkipped.size() + ", 失败 " + failed + " ===");
            if (!changedSkipped.isEmpty()) {
                System.out.println("RESULT: SYNC-CHANGED-SKIPPED " + changedSkipped.size()
                        + " —— 下列脚本内容变了但**没有重跑**(默认保护);确需重放:DbSync --replay-changed"
                        + (isProd ? " --force-prod" : "") + ",或单条 DbSync run <脚本>");
                for (String s : changedSkipped) System.out.println("   - " + s);
            }
            System.exit(failed > 0 ? 1 : 0);
        } catch (SQLException e) {
            System.err.println("[FATAL] " + e.getMessage());
            System.exit(1);
        }
    }

    static List<String> readManifest(Path manifest) throws Exception {
        List<String> out = new ArrayList<>();
        for (String line : Files.readAllLines(manifest, StandardCharsets.UTF_8)) {
            String t = line.trim();
            if (!t.isEmpty() && !t.startsWith("#")) out.add(t);
        }
        return out;
    }

    static void ensureLogTable(Connection c) throws SQLException {
        try (Statement st = c.createStatement()) {
            st.execute("IF OBJECT_ID('yj_schema_log') IS NULL CREATE TABLE yj_schema_log ("
                    + "script_name nvarchar(300) PRIMARY KEY, "
                    + "content_hash char(64) NOT NULL, "
                    + "applied_at datetime2 DEFAULT SYSDATETIME())");
        }
    }

    static String loggedHash(Connection c, String script) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT content_hash FROM yj_schema_log WHERE script_name = ?")) {
            ps.setString(1, script);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString(1) : null;
            }
        }
    }

    /** 已记录则更新哈希与时间,未记录则插入;返回是否为新插入 */
    static boolean markApplied(Connection c, String script, String hash) throws SQLException {
        try (PreparedStatement ins = c.prepareStatement(
                "INSERT INTO yj_schema_log (script_name, content_hash) SELECT ?, ? "
                + "WHERE NOT EXISTS (SELECT 1 FROM yj_schema_log WHERE script_name = ?)")) {
            ins.setString(1, script);
            ins.setString(2, hash);
            ins.setString(3, script);
            if (ins.executeUpdate() > 0) return true;
        }
        try (PreparedStatement upd = c.prepareStatement(
                "UPDATE yj_schema_log SET content_hash = ?, applied_at = SYSDATETIME() WHERE script_name = ?")) {
            upd.setString(1, hash);
            upd.setString(2, script);
            upd.executeUpdate();
        }
        return false;
    }

    static String sha256(Path file) throws Exception {
        byte[] data = Files.readAllBytes(file);
        byte[] d = MessageDigest.getInstance("SHA-256").digest(data);
        StringBuilder sb = new StringBuilder();
        for (byte b : d) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    /** 整行的无条件 `USE <库>`(不含 IF 守卫的形式)。 */
    static final Pattern BARE_USE =
            Pattern.compile("^\\s*USE\\s+\\[?([A-Za-z0-9_]+)\\]?\\s*;?\\s*$", Pattern.CASE_INSENSITIVE);

    /**
     * 取出脚本里的无条件 `USE <库>` 的库名,没有则返回 null。
     * 为什么要拦:实测「连 HSDZ_MES_TEST 后执行 USE HSDZ_MES」会把会话切到正式库
     * (DB_NAME() 由 HSDZ_MES_TEST 变 HSDZ_MES)——于是本类承诺的
     * 「YINJIA_SQL_DB=HSDZ_MES_TEST 给测试账套补迁移,不碰生产库」会被静默打穿:
     * 实际改的是正式库,测试库一条也没补,而且不报任何错。
     * 2026-09-21 已把清单里 98 个这样的脚本改成 `IF DB_NAME() = N'master' USE ...` 守卫形式,
     * 本检查用于拦住今后再写出来的同款脚本。
     */
    static String bareUseOf(String sql) {
        String noBlockComment = sql.replaceAll("(?s)/\\*.*?\\*/", "");
        for (String line : noBlockComment.split("\r?\n")) {
            String t = line.trim();
            if (t.isEmpty() || t.startsWith("--")) continue;
            Matcher m = BARE_USE.matcher(t);
            if (m.matches()) return m.group(1);
        }
        return null;
    }

    /** 脚本硬切的库与本次目标库不一致 → 中止整个执行(宁可不动,也不要静默改错库) */
    static void checkTargetDb(Path file, String script) {
        String sql;
        try {
            sql = Files.readString(file, StandardCharsets.UTF_8);
        } catch (Exception e) {
            return;
        }
        String used = bareUseOf(sql);
        if (used != null && !used.equalsIgnoreCase(DB)) {
            System.err.println("[FATAL] " + script + " 含无条件 `USE " + used + "`,而本次目标库是 " + DB + "。");
            System.err.println("        该行会把会话切到 " + used + " —— 等于改错库,且不会报错(静默失败)。");
            System.err.println("        改成 `IF DB_NAME() = N'master' USE " + used + ";` 或删除该行后重跑。");
            System.exit(3);
        }
    }

    static boolean runFile(Connection c, Path file) {
        System.out.println("== " + file.getFileName() + " ==");
        String raw;
        try {
            raw = Files.readString(file, StandardCharsets.UTF_8);
        } catch (Exception e) {
            System.err.println("  [读失败] " + e.getMessage());
            return false;
        }
        if (!raw.isEmpty() && raw.codePointAt(0) == 0xFEFF) raw = raw.substring(1);
        boolean hadError = false;
        try (Statement st = c.createStatement()) {
            // 防御:重置会话级执行开关(脚本内 SET NOEXEC ON 未复位会毒化整个连接,2026-09-15 实发)
            st.execute("SET NOEXEC OFF");
            int batches = 0;
            for (String batch : splitGo(raw)) {
                String b = batch.trim();
                if (b.isEmpty()) continue;
                st.execute(b);
                batches++;
                // 语句级错误(如建视图失败但批次继续)会以 SQLWarning 形式返回,必须检查,否则会静默漏建对象
                for (SQLWarning w = st.getWarnings(); w != null; w = w.getNextWarning()) {
                    if (!INFO_CODES.contains(w.getErrorCode())) {
                        // 白名单外非 0 码为真实错误(如 4502 列重复、207 列名无效)
                        System.err.println("  [语句错误] " + w.getMessage().trim() + " (code " + w.getErrorCode() + ")");
                        hadError = true;
                    } else if (w.getErrorCode() != 0) {
                        System.out.println("  [print] " + w.getMessage().trim());
                    }
                }
                st.clearWarnings();
                int u = st.getUpdateCount();
                if (u >= 0) System.out.println("  (" + u + " rows)");
            }
            if (hadError) { System.err.println("  [FAIL] " + file.getFileName() + " 有 " + batches + " 批,但部分语句报错,视为失败"); return false; }
            System.out.println("  [OK] " + batches + " batches");
            return true;
        } catch (SQLException e) {
            System.err.println("  [SQL失败] " + e.getMessage());
            return false;
        }
    }

    /** 按 GO 行切分(与 sqlcmd 一致) */
    static List<String> splitGo(String sql) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        for (String line : sql.split("\r?\n", -1)) {
            if (line.trim().matches("(?i)GO(\\s+\\d+)?")) { out.add(cur.toString()); cur.setLength(0); }
            else cur.append(line).append('\n');
        }
        out.add(cur.toString());
        return out;
    }
}
