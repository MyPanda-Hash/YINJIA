package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;

import static com.yinjia.mes.service.WoPickDemandService.revision;

/** 无工单的其他领料。申请和改量不创建出库单，只有仓库提交本轮才写 OTHER_OUT。 */
@Service
public class OtherPickService {
    public record Create(String 请求标识, Long 部门id, List<Item> 明细) {}
    public record Item(String 物料编码, BigDecimal 数量) {}
    public record Change(long id, String 版本, long 明细id, BigDecimal 数量) {}
    public record Issue(long id, String 版本, String 请求标识, List<Part> 明细) {}
    public record Part(long 明细id, BigDecimal 数量, String 仓库编码, String 批号) {}

    private static final BigDecimal LIMIT = BigDecimal.TEN.pow(14);
    private static final String CHANGED = "申请或发料进度已变化，请刷新后重试";
    private final JdbcTemplate db;
    private final OtherPickQueries queries;
    private final FormNoService numbers;
    private final ButtonService buttons;
    private final UnitQtyNormalizer units;

    public OtherPickService(JdbcTemplate db, OtherPickQueries queries, FormNoService numbers,
                            ButtonService buttons, UnitQtyNormalizer units) {
        this.db = db;
        this.queries = queries;
        this.numbers = numbers;
        this.buttons = buttons;
        this.units = units;
    }

    private static String actor() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth.getName().isBlank())
            throw new IllegalStateException("请重新登录");
        return auth.getName();
    }

    public Map<String,Object> list(boolean warehouse, boolean pending, int page, String keyword) {
        return queries.list(warehouse ? null : actor(), pending, page, text(keyword), null);
    }

    public Map<String,Object> pendingByMaterial(String code, int page) {
        String material = text(code);
        if (material.isEmpty()) throw new IllegalArgumentException("请扫描或输入有效物料码");
        return queries.list(null, true, page, "", material);
    }

    public Map<String,Object> material(String code) {
        if (text(code).isEmpty()) throw new IllegalArgumentException("请扫描或输入有效物料码");
        var found = db.queryForList("""
                SELECT TOP 2 RTRIM(存货编码) 物料编码,ISNULL(存货名称,N'') 物料名称,
                       ISNULL(规格型号,N'') 规格型号,ISNULL(计量单位,N'') 计量单位
                FROM dbo.bs_inv WHERE 存货编码=? AND ISNULL(asp_cancel,N'N')<>N'Y'
                      AND ISNULL(状态,N'启用')=N'启用' AND ISNULL(停用,0)=0
                """, code.trim());
        if (found.size() != 1) throw new IllegalArgumentException("未找到唯一的启用物料，请核对编码");
        var row = found.getFirst();
        // bs_inv 字段比其他出库单宽。申请时就提示，不能截断物料标识或生成无法发放的申请。
        if (text(row.get("物料编码")).length()>50 || text(row.get("物料名称")).length()>100
                || text(row.get("规格型号")).length()>100 || text(row.get("计量单位")).length()>20)
            throw new IllegalArgumentException("物料资料超出其他出库单字段长度，请核对商品档案");
        return row;
    }

    private static String text(Object o) { return Objects.toString(o,"").trim(); }

    private static void checkRequest(String key, List<?> lines) {
        if (text(key).isEmpty() || key.length()>64 || lines==null || lines.isEmpty() || lines.stream().anyMatch(Objects::isNull))
            throw new IllegalArgumentException("请核对申请明细后重新提交");
    }

    private static void checkRetry(String digest, Map<String,Object> receipt) {
        if (!digest.equals(receipt.get("请求摘要"))) throw new IllegalStateException(CHANGED);
    }

    private void checkQuantity(BigDecimal qty, Map<String,Object> line) {
        if (qty==null || qty.signum()<=0 || qty.compareTo(LIMIT)>=0 || qty.stripTrailingZeros().scale()>4)
            throw new IllegalArgumentException("请输入大于零的数量，最多保留四位小数。");
        if (!units.unitOf(line).isEmpty() && qty.stripTrailingZeros().scale()>units.decimalsOf(line))
            throw new IllegalArgumentException("数量不符合计量单位精度");
    }

    private Map<String,Object> applicant(String account, Long department) {
        var rows = db.queryForList("""
                SELECT COALESCE(NULLIF(u.real_name,N''),u.username) 申请人,d.dept_name 部门
                FROM dbo.yj_user u LEFT JOIN dbo.yj_dept d ON d.id=COALESCE(?,u.dept_id)
                WHERE u.username=? AND ISNULL(u.asp_cancel,N'N')<>N'Y'
                """, department, account);
        if (rows.isEmpty() || text(rows.getFirst().get("部门")).isEmpty()
                || text(rows.getFirst().get("部门")).length()>50)
            throw new IllegalArgumentException("请选择领料部门");
        return rows.getFirst();
    }

    @Transactional
    public Map<String,Object> create(Create body) {
        checkRequest(body.请求标识(),body.明细());
        String user = actor();
        String digest = revision(body);
        var existing = db.queryForList("""
                SELECT id,请求摘要 FROM dbo.bd_other_pick WITH (UPDLOCK,HOLDLOCK)
                WHERE asp_user1=? AND 请求标识=?
                """, user,body.请求标识());
        if (!existing.isEmpty()) {
            checkRetry(digest,existing.getFirst());
            return queries.read(((Number)existing.getFirst().get("id")).longValue());
        }
        var who = applicant(user,body.部门id());
        var lines = new LinkedHashMap<String,Map<String,Object>>();
        for (var item : body.明细()) {
            var line = material(item.物料编码());
            checkQuantity(item.数量(),line);
            line.put("申请数量",item.数量());
            if (lines.put(text(line.get("物料编码")),line)!=null)
                throw new IllegalArgumentException("物料已在清单中，请直接修改数量");
        }
        long id = db.queryForObject("""
                INSERT dbo.bd_other_pick(申请单号,申请人,部门,请求标识,请求摘要,版本,asp_user1,asp_time1)
                OUTPUT INSERTED.id VALUES(?,?,?,?,?,1,?,SYSDATETIME())
                """, Long.class,numbers.next("OQ",user),who.get("申请人"),who.get("部门"),body.请求标识(),digest,user);
        for (var line : lines.values()) {
            db.update("""
                    INSERT dbo.bl_other_pick(申请id,物料编码,物料名称,规格型号,计量单位,申请数量,撤回数量,asp_user1,asp_time1)
                    VALUES(?,?,?,?,?,?,0,?,SYSDATETIME())
                    """, id,line.get("物料编码"),line.get("物料名称"),line.get("规格型号"),line.get("计量单位"),
                    line.get("申请数量"),user);
        }
        return queries.read(id);
    }

    private Map<String,Object> checkVersion(long id, String version) {
        var doc = queries.read(id);
        if (!doc.get("版本").equals(version)) throw new IllegalStateException(CHANGED);
        return doc;
    }

    @SuppressWarnings("unchecked")
    private static Map<String,Object> line(Map<String,Object> doc, long lineId) {
        var lines = (List<Map<String,Object>>)doc.get("明细");
        return lines.stream().filter(l -> ((Number)l.get("id")).longValue()==lineId).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("未找到对应的申请明细"));
    }

    private static BigDecimal qty(Map<String,Object> row,String key) {
        return (BigDecimal)row.get(key);
    }

    private Map<String,Object> updated(long id, String user) {
        db.update("UPDATE dbo.bd_other_pick SET 版本=版本+1,asp_user2=?,asp_time2=SYSDATETIME() WHERE id=?", user,id);
        return queries.read(id);
    }

    @Transactional
    public Map<String,Object> change(Change body, boolean withdraw) {
        String user = actor();
        queries.lock(body.id(),user);
        var row = line(checkVersion(body.id(),body.版本()),body.明细id());
        BigDecimal requested = qty(row,"申请数量"), canceled = qty(row,"撤回数量");
        if (withdraw) {
            BigDecimal due = qty(row,"待发数量");
            if (due.signum()<=0) throw new IllegalStateException(CHANGED);
            canceled = canceled.add(due);
        } else {
            checkQuantity(body.数量(),row);
            requested = requested.add(body.数量());
            checkQuantity(requested,row);
        }
        if (db.update("""
                UPDATE dbo.bl_other_pick SET 申请数量=?,撤回数量=?,asp_user2=?,asp_time2=SYSDATETIME()
                WHERE 申请id=? AND id=? AND asp_cancel=N'N'
                """, requested,canceled,user,body.id(),body.明细id())!=1)
            throw new IllegalStateException(CHANGED);
        return updated(body.id(),user);
    }

    public List<Map<String,Object>> stock(long id, String code) {
        return db.queryForList("""
                SELECT s.存货编码,s.仓库,s.仓库编码,s.批号,s.现存量 FROM dbo.v_stock_pick s
                JOIN dbo.bs_wh w ON w.仓库编码=s.仓库编码
                JOIN dbo.bl_other_pick l ON l.物料编码=s.存货编码
                JOIN dbo.bd_other_pick h ON h.id=l.申请id
                WHERE h.id=? AND l.物料编码=? AND h.asp_cancel=N'N' AND l.asp_cancel=N'N' AND s.现存量>0
                  AND ISNULL(w.状态,N'启用')=N'启用' AND ISNULL(w.停用,0)=0 AND ISNULL(w.asp_cancel,'N')<>'Y'
                ORDER BY s.批号,s.仓库编码
                """,id,text(code));
    }

    public List<Map<String,Object>> warehouses() {
        return db.queryForList("""
                SELECT 仓库编码,仓库名称 仓库 FROM dbo.bs_wh
                WHERE ISNULL(状态,N'启用')=N'启用' AND ISNULL(停用,0)=0 AND ISNULL(asp_cancel,'N')<>'Y'
                ORDER BY 仓库编码
                """);
    }

    @Transactional
    public Map<String,Object> issue(Issue body) {
        checkRequest(body.请求标识(),body.明细());
        String user = actor(), digest = revision(body);
        queries.lock(body.id(),null);
        var receipts = db.queryForList("""
                SELECT 出库单号,请求摘要 FROM dbo.wo_other_pick_issue WHERE 申请id=? AND asp_user1=? AND 请求标识=?
                """,body.id(),user,body.请求标识());
        if (!receipts.isEmpty()) {
            var receipt = receipts.getFirst();
            checkRetry(digest,receipt);
            var doc = queries.read(body.id());
            if (!((List<?>)doc.get("出库单号")).contains(receipt.get("出库单号")))
                throw new IllegalStateException(CHANGED);
            return Map.of("出库单号",receipt.get("出库单号"),"申请",doc);
        }
        var before = checkVersion(body.id(),body.版本());
        var byLine = new HashMap<Long,BigDecimal>();
        var items = new ArrayList<Map<String,Object>>();
        var choices = warehouses();
        for (Part part : body.明细()) {
            var row = line(before,part.明细id());
            checkQuantity(part.数量(),row);
            BigDecimal total = byLine.merge(part.明细id(),part.数量(),BigDecimal::add);
            if (total.compareTo(qty(row,"待发数量"))>0)
                throw new IllegalArgumentException("本轮数量不能超过待发数量");
            var wh = choices.stream().filter(w -> text(w.get("仓库编码")).equals(text(part.仓库编码())))
                    .findFirst().orElseThrow(() -> new IllegalArgumentException("请选择发料仓库"));
            items.add(outItem(row,wh,part,items.size()+1));
        }
        String no = saveOut(before,items);
        db.update("""
                INSERT dbo.wo_other_pick_issue(申请id,出库单号,请求标识,请求摘要,asp_user1,asp_time1)
                VALUES(?,?,?,?,?,SYSDATETIME())
                """,body.id(),no,body.请求标识(),digest,user);
        var after = updated(body.id(),user);
        // 保存按面板标签和单位处理，落库数量必须和本轮实发一致，否则连出库单一起回滚。
        byLine.forEach((id,amount) -> {
            var actual = qty(line(after,id),"已发数量").subtract(qty(line(before,id),"已发数量"));
            if (actual.compareTo(amount)!=0) throw new IllegalStateException("出库数量不一致，本轮未提交");
        });
        return Map.of("出库单号",no,"申请",after);
    }

    private Map<String,Object> outItem(Map<String,Object> row, Map<String,Object> wh, Part part, int seq) {
        String lot = text(part.批号());
        if (lot.length()>50) throw new IllegalArgumentException("批号不能超过50个字符");
        // 【上线前改写】无批号沿用仓库验收期口径，见 docs/development/上线前必验-库存批次追溯.md。
        // 库存只用于获取批次价格。没有结存时仍允许选择有效仓库发料。
        var price = db.queryForObject("""
                SELECT ISNULL(MAX(结存单价),0) FROM dbo.v_stock_pick
                WHERE 存货编码=? AND 仓库编码=? AND ISNULL(批号,N'')=?
                """,BigDecimal.class,row.get("物料编码"),wh.get("仓库编码"),lot);
        var item = new LinkedHashMap<String,Object>();
        item.put("序号",seq);
        item.put("存货编码",row.get("物料编码"));
        item.put("存货名称",row.get("物料名称"));
        item.put("规格型号",row.get("规格型号"));
        item.put("计量单位",row.get("计量单位"));
        item.put("仓库",wh.get("仓库"));
        item.put("仓库编码",wh.get("仓库编码"));
        item.put("批次号",lot);
        item.put("数量",part.数量());
        item.put("单价",price);
        item.put("金额",price.multiply(part.数量()).setScale(4,RoundingMode.HALF_UP));
        item.put("明细备注","扫码其他领料");
        return item;
    }

    private String saveOut(Map<String,Object> doc,List<Map<String,Object>> items) {
        var form = new LinkedHashMap<String,Object>();
        form.put("单据日期",LocalDate.now().toString());
        form.put("业务类型","其他出库");
        form.put("部门",doc.get("部门"));
        // 经手人由原保存链按当前仓库账号写入。领料部门和申请人来自本次申请。
        form.put("备注","扫码其他领料(移动端) "+doc.get("申请单号")+" "+doc.get("申请人"));
        form.put("detail",Map.of("items",items));
        var saved = buttons.callButton("OTHER_OUT","保存",form,null);
        String no = text(saved.get("编号"));
        if (no.isEmpty()) throw new IllegalStateException("未取得其他出库单号");
        return no;
    }
}
