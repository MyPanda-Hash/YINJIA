import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.PanelRegistry;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * ProbeChangeDeptRows —— 直接调用**已编译的真实代码** ButtonService 的私有方法，验证 task-4
 * 「按会签人铺部门评审行」（不启服务、不动 8090、只打测试账套）。
 *
 * 覆盖两层：
 *   A. 判定逻辑：changeDeptRows / changeSignersFor / changeDeptRowsOfSigners
 *      （会签人账号 → 纸面部门行，按 yj_change_dept.sort；分摊全角逗号、admin、空值回退）。
 *   B. 落库效果：ensureChangeDeptRows(def, no, user, head) 真跑 ——
 *      造一张「改造前」的 7 行草稿，逐轮改会签人，核对存活行集 / 软删 / 复活 / 有内容不删 / 不重复插行，
 *      跑完把造的数据**全部删干净**（head + detail），最后打印清理结果。
 *
 * 用法（在 backend/ 目录）：
 *   java -Dstdout.encoding=UTF-8 -cp "target/classes;..\tools\archive\_rd-change-deptrows-20261202\cp.txt" `
 *        ..\tools\archive\_rd-change-deptrows-20261202\ProbeChangeDeptRows.java `
 *        "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false" yinjia <pass>
 */
public class ProbeChangeDeptRows {
    static JdbcTemplate jdbc;
    static ButtonService svc;
    static PanelRegistry.PanelDef def;
    static Method ensure;

    public static void main(String[] args) throws Exception {
        DriverManagerDataSource ds = new DriverManagerDataSource(args[0], args[1], args[2]);
        jdbc = new JdbcTemplate(ds);
        svc = newButtonService();

        Method all = priv("changeDeptRows");
        Method signersOf = priv("changeSignersFor", Map.class, String.class);
        Method rowsOf = priv("changeDeptRowsOfSigners", List.class, List.class);
        ensure = priv("ensureChangeDeptRows", PanelRegistry.PanelDef.class, String.class, String.class, Map.class);
        // RD_CHANGE 的 PanelDef（其余字段与本方法无关；lineTable/groupCol 必须对）
        def = new PanelRegistry.PanelDef("RD_CHANGE", "产品变更申请表", null, "研发", "doc",
                "rd_change_detail", "rd_change_head", "单据编号", null, null, null, null, null,
                "items", null, null, List.of());

        System.out.println("== A. 判定逻辑 ==");
        System.out.println("1) 纸面部门全量(按 yj_change_dept.sort) = " + all.invoke(svc));
        String[][] cases = {
                {"cmj、fengmin", "车美晶+冯敏(任务书用例:期望 开发部+品质部)"},
                {"fengmin，cmj", "冯敏+车美晶(全角逗号、顺序颠倒:仍按纸面顺序)"},
                {"cmj", "只剩车美晶"},
                {"admin", "admin(无 dept_id:映射不到部门 ⇒ 不删行,只留痕)"},
                {"", "会签人为空(回退:全部部门)"},
        };
        for (String[] c : cases) {
            Map<String, Object> head = new LinkedHashMap<>();
            head.put("会签人", c[0]);
            @SuppressWarnings("unchecked")
            List<String> signers = (List<String>) signersOf.invoke(svc, head, "PROBE-NO-SUCH-DOC");
            @SuppressWarnings("unchecked")
            List<String> want = (List<String>) rowsOf.invoke(svc, signers, all.invoke(svc));
            String effective = signers.isEmpty() ? String.valueOf(all.invoke(svc)) : String.valueOf(want);
            System.out.println("   「" + c[0] + "」=" + c[1] + "\n     账号=" + signers
                    + "  期望部门行=" + want + "  实际生效行集=" + effective);
        }

        System.out.println("\n== B. 落库效果(真实调用 ensureChangeDeptRows) ==");
        String no = "CHG-PROBE-T4-" + System.currentTimeMillis();
        try {
            // 造一张「改造前」的草稿：7 个部门行全在（模拟 2026-12-02 之前的建单结果）
            jdbc.update("INSERT INTO rd_change_head (单据编号, 会签人, asp_user1, asp_time1) VALUES (?, N'cmj、fengmin', N'probe', SYSDATETIME())", no);
            for (Object d : (List<?>) all.invoke(svc)) {
                jdbc.update("INSERT INTO rd_change_detail (单据编号, 表区, 部门, 变更后内容, asp_user1, asp_time1)"
                        + " VALUES (?, N'部门评审意见', ?, N'', N'probe', SYSDATETIME())", no, d);
            }
            dump("改前（模拟老草稿 7 行）", no);

            call(no, "cmj", "cmj、fengmin");
            dump("① 会签人=cmj、fengmin ⇒ 只留 开发部+品质部", no);

            call(no, "cmj", "fengmin");
            dump("② 会签人=fengmin ⇒ 品质部(空行)应被软删", no);

            // 给品质部填上评审意见并复活（模拟"别人已经写过内容"），再收窄到 fengmin
            jdbc.update("UPDATE rd_change_detail SET asp_cancel='N', 变更后内容=N'品质部已填的意见'"
                    + " WHERE 单据编号=? AND 部门=N'品质部'", no);
            call(no, "fengmin", "fengmin");
            dump("③ 品质部已有内容 + 会签人=fengmin ⇒ 有内容的行**不删**（只留痕）", no);

            call(no, "cmj", "cmj、fengmin");
            dump("④ 会签人回到 cmj、fengmin ⇒ 品质部/开发部 都在、无重复行", no);

            Integer dup = jdbc.queryForObject("SELECT COUNT(*) FROM (SELECT 部门 FROM rd_change_detail"
                    + " WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y' GROUP BY 部门 HAVING COUNT(*)>1) t",
                    Integer.class, no);
            System.out.println("   重复部门行 = " + dup + "（应为 0）");
        } finally {
            int d = jdbc.update("DELETE FROM rd_change_detail WHERE 单据编号 = ?", no);
            int h = jdbc.update("DELETE FROM rd_change_head WHERE 单据编号 = ?", no);
            Integer leftD = jdbc.queryForObject("SELECT COUNT(*) FROM rd_change_detail WHERE 单据编号 = ?", Integer.class, no);
            Integer leftH = jdbc.queryForObject("SELECT COUNT(*) FROM rd_change_head WHERE 单据编号 = ?", Integer.class, no);
            System.out.println("\n== C. 清理 ==\n   删除 detail=" + d + " head=" + h
                    + "；残留 detail=" + leftD + " head=" + leftH + "（都应为 0）");
        }
    }

    private static ButtonService newButtonService() throws Exception {
        Constructor<?> ctor = ButtonService.class.getDeclaredConstructors()[0];
        Class<?>[] pt = ctor.getParameterTypes();
        Object[] a = new Object[pt.length];
        for (int i = 0; i < pt.length; i++) a[i] = pt[i] == JdbcTemplate.class ? jdbc : null;
        ctor.setAccessible(true);
        return (ButtonService) ctor.newInstance(a);
    }

    private static void call(String no, String user, String signers) throws Exception {
        Map<String, Object> head = new LinkedHashMap<>();
        head.put("会签人", signers);
        ensure.invoke(svc, def, no, user, head);
    }

    private static void dump(String title, String no) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, 部门, ISNULL(变更后内容,N'') AS c, ISNULL(asp_cancel,'N') AS x FROM rd_change_detail"
                        + " WHERE 单据编号 = ? ORDER BY id", no);
        List<String> alive = new ArrayList<>();
        List<String> dead = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String tag = r.get("部门") + "(id=" + r.get("id") + (String.valueOf(r.get("c")).isEmpty() ? "" : ",内容=" + r.get("c")) + ")";
            if ("Y".equals(String.valueOf(r.get("x")))) dead.add(tag); else alive.add(tag);
        }
        System.out.println("   " + title + "\n     存活=" + alive + "\n     软删=" + dead);
    }

    private static Method priv(String name, Class<?>... types) throws Exception {
        Method m = ButtonService.class.getDeclaredMethod(name, types);
        m.setAccessible(true);
        return m;
    }
}
