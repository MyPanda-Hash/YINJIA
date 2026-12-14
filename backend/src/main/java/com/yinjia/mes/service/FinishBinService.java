package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

/** 只记 MES 仓位作业。金蝶同步负责实际仓库总量，销售应发由当前有效出库行投影。 */
@Service
public class FinishBinService {
    private static final Logger log=LoggerFactory.getLogger(FinishBinService.class);
    private final JdbcTemplate db;
    public FinishBinService(JdbcTemplate db) { this.db=db; }

    public record Line(long 入库行id,String 仓库编码,String 批次号,String 调出仓位,String 调入仓位,
                       String 计量单位,BigDecimal 数量) {}
    public record Job(String 请求号,String 入库单号,String 扫码,long 销售行id,String 原作业单号,List<Line> 明细,
                      String 撤销原因,boolean 确认未发货,List<String> 已确认差额) {
        public Job(String id,String receipt,String scan,long sale,String original,List<Line> lines) {
            this(id,receipt,scan,sale,original,lines,null,false,null);
        }

        // 二次确认和网络重试共用原请求号；保留旧版摘要，避免响应丢失后重记。
        String identity() {
            String base="Job[请求号="+请求号+", 入库单号="+入库单号+", 扫码="+扫码+", 销售行id="+销售行id
                    +", 原作业单号="+原作业单号+", 明细="+明细+"]";
            return s(原作业单号).isEmpty() ? base : base+"|"+确认未发货+"|"+s(撤销原因);
        }
    }

    public static final class Shortage extends RuntimeException {
        private final List<String> details;
        Shortage(List<String> details) { this.details=List.copyOf(details); }
        public List<String> details() { return details; }
    }

    private static String s(Object v) { return v==null?"":v.toString().trim(); }
    private static BigDecimal n(Object v) { return v==null?BigDecimal.ZERO:new BigDecimal(s(v)); }
    private static void check(boolean ok,String msg) { if (!ok) throw new IllegalArgumentException(msg); }
    private static Map<String,Object> one(List<Map<String,Object>> rows) {
        check(rows.size()==1,"来源已变化，请刷新后重试");
        return rows.getFirst();
    }
    private List<Map<String,Object>> bins() {
        return db.queryForList("""
            SELECT DISTINCT b.仓库编码,b.仓位编码 FROM dbo.bs_wh_loc b JOIN dbo.bs_wh w ON b.仓库编码=w.仓库编码
            WHERE ISNULL(b.asp_cancel,'N')<>'Y' AND ISNULL(b.停用,0)=0 AND ISNULL(w.停用,0)=0
              AND ISNULL(w.asp_cancel,'N')<>'Y' AND b.仓位编码 NOT IN (N'备货仓',N'待分仓','')
            ORDER BY b.仓库编码,b.仓位编码
            """);
    }
    public Map<String,Object> receipt(String no) {
        var lines=db.queryForList("SELECT * FROM dbo.v_finish_receipt WHERE 入库单号=? ORDER BY 入库行id",no);
        check(!lines.isEmpty(),"仅已审核且已转ERP的有效入库单可分仓");
        Integer count=db.queryForObject("SELECT COUNT(*) FROM dbo.bl_finish_in WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'",Integer.class,no);
        check(count!=null && count==lines.size(),"请核对入库单仓库及仓位档案");
        return Map.of("明细",lines,"仓位",bins());
    }

    private Map<String,Object> resolve(String raw) {
        String q=s(raw);
        check(!q.isBlank() && q.length()<=1200,"请扫描成品码或输入物料编码");
        if (q.startsWith("FG1:") || q.contains("@FG2:")) {
            String key=q.contains("@FG2:")?q.substring(q.lastIndexOf('@')+1):q;
            var box=one(db.queryForList("""
                SELECT h.产品编码,h.批号 批次号,h.入库单号,d.箱码,d.装箱数量,COALESCE(d.码文,d.箱码) 码文,
                  d.装箱数量-ISNULL((SELECT SUM(CASE WHEN j.操作类型=N'拣货' THEN j.数量 ELSE -j.数量 END)
                  FROM dbo.v_finish_jobs j WHERE j.箱码=d.箱码 AND j.销售行id IS NOT NULL),0) 剩余件数
                FROM dbo.wo_finish_label_detail d JOIN dbo.wo_finish_label_head h ON h.单据编号=d.单据编号
                WHERE d.箱码=? AND d.asp_cancel='N' AND h.asp_cancel='N'
                AND EXISTS(SELECT 1 FROM dbo.v_finish_receipt r WHERE r.入库单号=h.入库单号
                    AND r.产品编码=h.产品编码 AND r.批次号=h.批号 AND r.工单号=h.工单号 AND r.工单行号=h.工单行号)
                """,key));
            check(q.equals(box.get("码文")),"箱码与登记内容不一致");
            return box;
        }
        check(!q.startsWith("PREVIEW:") && !q.startsWith("FG2:"),"请扫描完整的成品码");
        String[] parts=q.split("[@|]",-1);
        int i=q.contains("@")?1:0;
        check(parts.length>i && !parts[i].isBlank() && parts.length<=(i==1?4:2),"请核对物料码");
        return Map.of("产品编码",s(parts[i]),"批次号",parts.length>i+1?s(parts[i+1]):"");
    }

    public Map<String,Object> scan(String raw,boolean pick) {
        var box=resolve(raw);
        Object item=box.get("产品编码");
        var rows=db.queryForList("""
            SELECT 仓库编码,仓库,产品编码,MAX(产品名称) 产品名称,计量单位,批次号,仓位,
                   SUM(现存量) 现存量,MIN(上架时间) 上架时间 FROM dbo.v_finish_position
            WHERE 产品编码=? GROUP BY 仓库编码,仓库,产品编码,计量单位,批次号,仓位 HAVING SUM(现存量)<>0
            ORDER BY CASE WHEN 批次号=? THEN 0 ELSE 1 END,MIN(上架时间),仓位
            """,item,box.get("批次号"));
        var sales=pick?db.queryForList("""
            SELECT * FROM dbo.v_finish_stage WHERE 产品编码=? AND 待拣数量>0 ORDER BY 单据日期,销售出库单号,出库行号
            """,item):List.of();
        return Map.of("扫描",box,"明细",rows,"销售",sales,"仓位",pick?List.of():bins());
    }

    // 同一账套的作业提交和撤销串行。读取派生余额前先锁定，重复请求返回原单。
    static void lock(JdbcTemplate db) {
        // JDBC 隐式事务第一次读表才真正开始。锁范围表的首键（空表锁键区间），直到事务结束。
        db.queryForList("SELECT TOP 1 id FROM dbo.bs_finish_bin_scope WITH(UPDLOCK,HOLDLOCK) ORDER BY id");
    }
    static void guardReceipt(JdbcTemplate db,String no) {
        lock(db);
        var used=db.queryForList("""
            SELECT TOP 1 入库行id FROM dbo.v_finish_jobs WHERE 入库单号=? AND 操作类型 IN (N'分仓',N'撤销分仓')
            GROUP BY 入库行id HAVING SUM(CASE WHEN 操作类型=N'分仓' THEN 数量 ELSE -数量 END)>0
            """,no);
        check(used.isEmpty(),"请先撤销关联的成品分仓作业");
    }

    @Transactional
    public Map<String,Object> commit(String type,Job job,String user) {
        check(job!=null && s(job.请求号()).matches("[a-zA-Z0-9-]{16,80}"),"请刷新后重试");
        lock(db);
        String hash;
        try {
            hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest((type+"|"+user+"|"+job.identity()).getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
        var prior=db.queryForList("SELECT 单据编号,请求摘要 FROM dbo.bd_finish_bin WHERE 请求号=?",job.请求号());
        if (!prior.isEmpty()) {
            check(hash.equals(prior.getFirst().get("请求摘要")),"请求已变更，请重新扫码");
            return Map.of("单据编号",prior.getFirst().get("单据编号"));
        }
        boolean reverse=!s(job.原作业单号()).isEmpty();
        String no="FB-"+UUID.randomUUID().toString().replace("-","").toUpperCase(Locale.ROOT);
        String receipt=type.equals("分仓")?s(job.入库单号()):"";
        String erp="";
        if (reverse) {
            check(!s(job.撤销原因()).isBlank() && s(job.撤销原因()).length()<=32,"请填写撤销原因（最多32字）");
            if ("拣货".equals(type)) check(job.确认未发货(),"请确认货物尚未发走");
            var h=one(db.queryForList("SELECT * FROM dbo.bd_finish_bin WHERE 单据编号=? AND 操作类型=?",job.原作业单号(),type));
            receipt=s(h.get("入库单号"));
            erp=s(h.get("ERP单号"));
        } else if (type.equals("分仓")) {
            receipt(receipt);
            erp=s(one(db.queryForList("SELECT ERP单号 FROM dbo.bd_finish_in WITH(UPDLOCK,HOLDLOCK) WHERE 单据编号=?",receipt)).get("ERP单号"));
        }
        db.update("""
            INSERT dbo.bd_finish_bin(单据编号,操作类型,请求号,请求摘要,入库单号,ERP单号,原作业单号,asp_user1)
            VALUES(?,?,?,?,?,?,?,?)
            """,no,reverse?"撤销"+type:type,job.请求号(),hash,receipt,erp,job.原作业单号(),user);
        if (reverse) {
            reverse(job.原作业单号(),no,user);
            String panel=switch (type) {
                case "拣货" -> "成品扫码出库记录";
                case "移位" -> "扫码调拨仓位记录";
                default -> "成品单分仓";
            };
            // 原因与反向作业同事务入账，记录通过反向作业单号关联原单。
            String action="撤销"+type+("拣货".equals(type)?"（确认未发货）":"")+" "+s(job.撤销原因());
            db.update("""
                INSERT dbo.yj_usage_log(user_name,real_name,event_type,panel_name,action_name,doc_no)
                VALUES(?,COALESCE((SELECT real_name FROM dbo.yj_user WHERE username=?),?),'action',?,?,?)
                """,user,user,user,panel,action,no);
        } else {
            var shortages=new ArrayList<String>();
            check(job.明细()!=null && !job.明细().isEmpty() && job.明细().size()<=200,"请选择仓位并填写数量");
            var valid=bins();
            if (type.equals("移位")) {
                var box=resolve(job.扫码());
                if (box.containsKey("箱码")) {
                    var total=job.明细().stream().filter(Objects::nonNull).map(Line::数量)
                            .filter(Objects::nonNull).reduce(BigDecimal.ZERO,BigDecimal::add);
                    check(total.compareTo(n(box.get("剩余件数")))<=0,"超过该箱剩余件数");
                }
            }
            for (var line:job.明细()) {
                check(line!=null && line.数量()!=null && line.数量().signum()>0 && line.数量().scale()<=4,"数量必须大于零且最多四位小数");
                if (!type.equals("拣货")) validateBin(valid,line.仓库编码(),line.调入仓位());
                if (type.equals("分仓")) allocate(no,receipt,line,user);
                else {
                    validateBin(valid,line.仓库编码(),line.调出仓位());
                    move(no,line,job,type.equals("拣货"),user,shortages);
                }
            }
            // 未确认或提交期间库存变化，整单回滚。确认后重新加锁计算，不信任页面缓存值。
            if (!shortages.isEmpty() && !shortages.equals(job.已确认差额())) throw new Shortage(shortages);
        }
        if (type.equals("分仓")) {
            // 专用接口提交即生效，由通用只读单据面板展示，不能默认为草稿或伪造审核人。
            db.update("""
                INSERT dbo.yj_doc_status(panel_code,doc_no,saved,effective,update_at)
                VALUES('FINISH_BIN',?,'Y','Y',SYSDATETIME())
                """,no);
            if (reverse) db.update("""
                UPDATE dbo.yj_doc_status SET effective='N',canceled='Y',cancel_by=?,cancel_at=SYSDATETIME()
                WHERE panel_code='FINISH_BIN' AND doc_no=?
                """,user,job.原作业单号());
        }
        return Map.of("单据编号",no);
    }

    private static void validateBin(List<Map<String,Object>> valid,String wh,String bin) {
        check(valid.stream().anyMatch(r->s(r.get("仓库编码")).equals(wh) && s(r.get("仓位编码")).equals(bin)),
              "仓位不存在、已停用或不属于当前仓库");
    }

    private void allocate(String no,String receipt,Line l,String user) {
        var r=one(db.queryForList("SELECT * FROM dbo.v_finish_receipt WHERE 入库单号=? AND 入库行id=?",receipt,l.入库行id()));
        check(s(r.get("仓库编码")).equals(l.仓库编码()) && s(r.get("批次号")).equals(l.批次号()),"来源已变化，请刷新后重试");
        check(!s(l.批次号()).isBlank() && !"PC0000".equalsIgnoreCase(l.批次号()),"请核对实际批次号");
        check(s(r.get("基本单位名称")).isBlank() || s(r.get("基本单位名称")).equals(s(r.get("计量单位"))),"请先核对基本单位换算");
        check(l.数量().compareTo(n(r.get("待分数量")))<=0,"分仓数量超过待分数量");
        post(no,r,null,l.调入仓位(),l.数量(),Map.of(),null,user);
    }

    private void move(String no,Line l,Job job,boolean pick,String user,List<String> shortages) {
        var box=resolve(job.扫码());
        String dest=pick?"备货仓":l.调入仓位();
        check(!dest.equals(l.调出仓位()),"调入和调出仓位不能相同");
        Map<String,Object> sale=Map.of();
        if (pick) {
            one(db.queryForList("SELECT id FROM dbo.bl_sale_out WITH(UPDLOCK,HOLDLOCK) WHERE id=?",job.销售行id()));
            sale=one(db.queryForList("""
                SELECT * FROM dbo.v_finish_stage WHERE 销售行id=? AND 产品编码=? AND 仓库编码=? AND 计量单位=? AND 待拣数量>0
                """,job.销售行id(),box.get("产品编码"),l.仓库编码(),l.计量单位()));
            check(l.数量().compareTo(n(sale.get("待拣数量")))<=0,"超过销售行待拣数量");
            check(sale.get("指定批次")==null || s(sale.get("指定批次")).equals(l.批次号()),"与销售指定批次不符");
        }
        boolean carton=box.containsKey("箱码");
        if (carton) {
            check(l.批次号().equals(box.get("批次号")),"箱码不能跨批次使用");
            check(l.数量().compareTo(n(box.get("剩余件数")))<=0,"超过该箱剩余件数");
        }
        var sources=db.queryForList("""
            SELECT * FROM dbo.v_finish_position WHERE 产品编码=? AND 仓库编码=? AND 批次号=? AND 仓位=? AND 计量单位=?
             AND (?='' OR 入库单号=?) ORDER BY 上架时间,入库行id
            """,box.get("产品编码"),l.仓库编码(),l.批次号(),l.调出仓位(),l.计量单位(),
                s(box.get("入库单号")),s(box.get("入库单号")));
        check(!sources.isEmpty(),"来源已变化，请刷新后重试");
        BigDecimal available=sources.stream().map(r->n(r.get("现存量"))).reduce(BigDecimal.ZERO,BigDecimal::add);
        if (available.compareTo(l.数量())<0) {
            BigDecimal gap=l.数量().subtract(available);
            String detail=String.join(" · ",l.仓库编码(),l.调出仓位(),l.批次号(),gap.stripTrailingZeros().toPlainString()+" "+l.计量单位());
            shortages.add(detail);
            log.warn("成品仓位不足 单号={} 物料={} 仓库/仓位/批次/差额={}",no,box.get("产品编码"),detail);
        }
        BigDecimal left=l.数量();
        for (var r:sources) {
            BigDecimal amount=n(r.get("现存量")).min(left);
            if (amount.signum()<=0) continue;
            post(no,r,l.调出仓位(),dest,amount,sale,box.get("箱码"),user);
            left=left.subtract(amount);
        }
        // 与仓库总账的验收口径一致：现存量不足只告警。不得跨批次、跨销售行补差。
        if (left.signum()>0) {
            post(no,sources.getLast(),l.调出仓位(),dest,left,sale,box.get("箱码"),user);
        }
    }

    private void reverse(String original,String no,String user) {
        check(db.queryForObject("SELECT COUNT(*) FROM dbo.bd_finish_bin WHERE 原作业单号=?",Integer.class,original)==1,
              "该作业已撤销");
        var lines=db.queryForList("SELECT * FROM dbo.v_finish_jobs WHERE 单据编号=? ORDER BY id DESC",original);
        check(!lines.isEmpty(),"来源已变化，请刷新后重试");
        for (var row:lines) {
            String from=s(row.get("调入仓位"));
            if ("备货仓".equals(from)) {
                // 金蝶审核是挂账起点，不能据此判定已经发货。来源关闭、作废或已被替换时禁止普通撤销。
                var sale=db.queryForList("""
                    SELECT h.发货状态,h.发货日期 FROM dbo.bl_sale_out d WITH(UPDLOCK,HOLDLOCK)
                    JOIN dbo.bd_sale_out h WITH(UPDLOCK,HOLDLOCK) ON h.单据编号=d.单据编号
                    JOIN dbo.v_finish_demand v ON v.销售行id=d.id
                    WHERE d.id=? AND v.销售出库单号=? AND v.出库行号=? AND v.仓库编码=? AND v.产品编码=?
                      AND v.计量单位=? AND (v.指定批次 IS NULL OR v.指定批次=?)
                    """,row.get("销售行id"),row.get("销售出库单号"),row.get("出库行号"),row.get("仓库编码"),
                          row.get("产品编码"),row.get("计量单位"),row.get("批次号"));
                check(sale.size()==1,"销售出库来源已失效或变化，请核对后处理");
                // 本机同步行目前多为空，此时必须由操作人明确确认。部分发货及未知状态走人工核对。
                var header=sale.getFirst();
                check(header.get("发货日期")==null && Set.of("","未发货").contains(s(header.get("发货状态"))),
                        "已有发货信息或状态不明，请核对后走退货或纠错流程");
            } else {
                // 已被下游使用的来源必须先撤销后续作业，不能靠撤销制造负数。
                BigDecimal left=db.queryForObject("""
                    SELECT ISNULL(SUM(现存量),0) FROM dbo.v_finish_position WHERE 入库行id=? AND 仓位=?
                    """,BigDecimal.class,row.get("入库行id"),from);
                check(left!=null && left.compareTo(n(row.get("数量")))>=0,"请先撤销下游作业");
            }
            post(no,row,from,(String)row.get("调出仓位"),n(row.get("数量")),row,row.get("箱码"),user);
        }
    }

    private void post(String no,Map<String,Object> r,String from,String to,BigDecimal qty,
                      Map<String,Object> sale,Object box,String user) {
        db.update("""
            INSERT dbo.bl_finish_bin(单据编号,入库单号,入库行id,工单号,工单行号,产品编码,产品名称,规格型号,
               计量单位,批次号,仓库编码,仓库,调出仓位,调入仓位,数量,销售行id,销售出库单号,出库行号,销售订单号,订单行号,箱码,asp_user1)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,no,r.get("入库单号"),r.get("入库行id"),r.get("工单号"),r.get("工单行号"),r.get("产品编码"),
            r.get("产品名称"),r.get("规格型号"),r.get("计量单位"),r.get("批次号"),r.get("仓库编码"),r.get("仓库"),
            from,to,qty,sale.get("销售行id"),sale.get("销售出库单号"),sale.get("出库行号"),
            sale.get("销售订单号"),sale.get("订单行号"),box,user);
    }
}
