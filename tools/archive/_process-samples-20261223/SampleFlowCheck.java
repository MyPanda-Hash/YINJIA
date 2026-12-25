import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.QueryService;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.UUID;

/** 与 MobilePatrolCheck 共用受本机测试库限制的数据源。只操作临时单据，强制回滚。 */
public class SampleFlowCheck {
    private static void login(String account) {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(account, null, List.of()));
    }
    private static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
        System.out.println("[PASS] " + what);
    }

    private static void denied(QueryService query, ButtonService buttons, String panel, String no, String reason) {
        var row = query.sampleFlowRows(panel).stream().filter(x -> no.equals(x.get("单据编号"))).findFirst().orElseThrow();
        check(Boolean.FALSE.equals(row.get("可编辑进度")), panel + " " + reason + "列表只读");
        try {
            buttons.updateSampleProgress(panel, no, "覆盖");
            throw new AssertionError(reason + "越权写入");
        } catch (AccessDeniedException expected) {
            check(true, reason + "写入被拒绝");
        }
    }

    private static void submit(JdbcTemplate db, String panel, String no, String actor) {
        db.update("UPDATE yj_doc_status SET pending_by=?, pending_at=GETDATE() WHERE panel_code=? AND doc_no=?",
                actor, panel, no);
        db.update("INSERT INTO yj_form_approval(panel_code,form_no,action,result,node_no,operator,create_time)"
                + " VALUES(?,?,'SUBMIT','PENDING',1,?,SYSDATETIME())", panel, no, actor);
    }

    public static void main(String[] args) {
        DataSourceRouter.use(DataSourceRouter.TEST);
        String no = "S" + UUID.randomUUID().toString().substring(0, 12);
        try (var context = new SpringApplicationBuilder(MobilePatrolCheck.class)
                .web(WebApplicationType.NONE).run("--kingdee.push.warmup=false")) {
            var db = context.getBean(JdbcTemplate.class);
            var tx = new TransactionTemplate(context.getBean(DataSourceTransactionManager.class));
            var query = context.getBean(QueryService.class);
            var buttons = context.getBean(ButtonService.class);
            for (String panel : List.of("RD_SAMPLE_EXT", "RD_SAMPLE_ND")) {
                String prefix = panel.equals("RD_SAMPLE_EXT") ? "rd_sample_ext" : "rd_sample_nondev";
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
                    login("admin");
                    db.update("INSERT INTO " + prefix + "_head(单据编号,单据日期,asp_user1,asp_cancel) VALUES(?, '2026-12-23','admin','N')", no);
                    db.update("INSERT INTO " + prefix + "_detail(单据编号,产品整体规格,炭棒规格,asp_cancel) VALUES(?,'88x22','17*9*58','N'),(?,'ignore','','Y')", no, no);
                    db.update("INSERT INTO yj_doc_status(panel_code,doc_no,archived,modify_state,update_at) VALUES(?,?,'Y','R',GETDATE())", panel, no);
                    // 纸面申请人与当前账号同名，缺失提交账号时不得按署名或创建人授权。
                    db.update("UPDATE " + prefix + "_head SET 申请=(SELECT COALESCE(NULLIF(real_name,N''),username)"
                            + " FROM yj_user WHERE username='admin') WHERE 单据编号=?", no);
                    denied(query, buttons, panel, no, "历史归档单无提交账号");
                    submit(db, panel, no, "admin");
                    buttons.updateSampleProgress(panel,no,"  正在打样  ");
                    var rows = query.sampleFlowRows(panel).stream().filter(x -> no.equals(x.get("单据编号"))).toList();
                    check(rows.size()==1, panel + " 一单一行");
                    var row = rows.getFirst();
                    check("正在打样".equals(row.get("进度描述")) && Boolean.TRUE.equals(row.get("可编辑进度")), "申请人填写进度后回读一致");
                    check("修改申请中".equals(row.get("单据状态")), "修改申请优先于原归档标记");
                    String sizes = String.valueOf(row.get("尺寸要求"));
                    check(sizes.contains("88x22") && sizes.contains("17*9*58") && !sizes.contains("ignore"), "检索仅聚合有效明细尺寸");
                    // 新一轮换人提交，旧提交人仍是创建人且纸面署名未变，不能继续修改。
                    submit(db, panel, no, no);
                    denied(query, buttons, panel, no, "换人提交后原提交人");
                    check("正在打样".equals(db.queryForObject("SELECT 进度描述 FROM " + prefix + "_head WHERE 单据编号=?",String.class,no)), "进度未被覆盖");
                    check(db.queryForObject("SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=? AND form_no=?",
                            Integer.class, panel, no)==2, "两轮审批留痕均在，修改进度未另增留痕");
                });
                check(db.queryForObject("SELECT (SELECT COUNT(*) FROM " + prefix + "_head WHERE 单据编号=?)"
                        + "+(SELECT COUNT(*) FROM " + prefix + "_detail WHERE 单据编号=?)"
                        + "+(SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=? AND doc_no=?)"
                        + "+(SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=? AND form_no=?)",
                        Integer.class,no,no,panel,no,panel,no)==0, panel + " 临时单据、明细、状态、审批留痕残留 0");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }
}
