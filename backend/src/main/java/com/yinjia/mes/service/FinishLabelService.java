package com.yinjia.mes.service;

import com.yinjia.mes.service.FinishCardRenderer.Card;
import com.yinjia.mes.service.FinishCardRenderer.Paper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.*;

/** 一次打码、各箱快照与站点任务共用一个事务，补打只取原记录。 */
@Service
public class FinishLabelService {
    public static final String TYPE="FINISH_LABEL";
    public interface Dispatcher {
        Map<String,Object> sendFinishLabels(Map<String,Object> job);
    }

    public record Form(long 行id,String 入库单号,String 产品编码,String 批号,String 已打数量,
                       String 炭棒尺寸,String 炭棒日期,String 组装日期,String 本次数量,String 每箱数量,
                       String 纸张,Boolean 带二维码,String 通道,String 请求号,String 打码单号,String 箱码) {}

    private final JdbcTemplate db;
    private final FinishLabelSource source;
    private final Dispatcher station;

    public FinishLabelService(JdbcTemplate db, FinishLabelSource source, Dispatcher station) {
        this.db=db;
        this.source=source;
        this.station=station;
    }

    private record Box(int seq,int qty,String code) {}
    private static String segment(Object v) {
        return str(v).replace("%","%25").replace("@","%40").replace("#","%23");
    }

    private static boolean complete(Map<String,Object> g) {
        String batch=str(g.get("批号"));
        return !str(g.get("工单号")).isBlank() && str(g.get("工单行号")).matches("[1-9][0-9]*")
                && !batch.isBlank() && !"PC0000".equalsIgnoreCase(batch);
    }

    static String carton(Map<String,Object> g,int qty,String id) {
        String wo=segment(g.get("工单号")), line=segment(g.get("工单行号")), batch=segment(g.get("批号"));
        if (!complete(g))
            throw new IllegalArgumentException("请核对工单号、工单行号和实际批次号");
        return wo+"#"+line+"@"+segment(g.get("产品编码"))+"@"+batch+"@"+qty+"@FG2:"+id;
    }

    private record Batch(String no,Card card,List<Box> boxes) {}

    private static String str(Object o) { return o==null ? "" : o.toString().trim(); }

    private static int quantity(String value) {
        if (!str(value).matches("[1-9][0-9]{0,8}")) throw new IllegalArgumentException("数量必须是正整数");
        return Integer.parseInt(str(value));
    }

    static List<Integer> split(int quantity,int perBox) {
        if (quantity<=0 || perBox<=0) throw new IllegalArgumentException("数量必须是正整数");
        if ((quantity-1)/perBox>=100) throw new IllegalArgumentException("每次最多打印100箱，请分次打码");
        var result=new ArrayList<Integer>();
        for (int left=quantity;left>0;left-=perBox) result.add(Math.min(left,perBox));
        return result;
    }

    private static Card card(Map<String,Object> g,Form input) {
        String spec=str(input.炭棒尺寸());
        if (spec.isEmpty() || spec.length()>80 || spec.chars().anyMatch(Character::isISOControl))
            throw new IllegalArgumentException("请核对炭棒尺寸");
        if (str(g.get("产品名称")).isEmpty()) throw new IllegalStateException("入库明细缺少产品名称");
        try {
            LocalDate carbon=LocalDate.parse(str(input.炭棒日期()));
            LocalDate assembly=LocalDate.parse(str(input.组装日期()));
            if (carbon.isAfter(assembly) || assembly.isAfter(LocalDate.now(FinishLabelSource.FACTORY)))
                throw new IllegalArgumentException("炭棒日期不能晚于组装日期，组装日期不能晚于今天");
            return new Card(str(g.get("产品编码")),str(g.get("产品名称")),spec,carbon,assembly);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("请填写炭棒日期和组装日期");
        }
    }

    public Map<String,Object> preview(Form f) {
        return render(f,true,false,"");
    }

    @Transactional
    public Map<String,Object> print(Form f,boolean reprint,String user) {
        return render(f,false,reprint,user);
    }

    private Map<String,Object> render(Form f,boolean preview,boolean reprint,String user) {
        Paper paper=Paper.of(f.纸张());
        boolean qr=!Boolean.FALSE.equals(f.带二维码());
        boolean queued="station".equals(f.通道());
        if (!queued && !"page".equals(f.通道())) throw new IllegalArgumentException("请选择打印方式");
        var g=source.source(f.行id(),!preview);
        if (!str(g.get("产品编码")).equals(str(f.产品编码())) || !str(g.get("入库单号")).equals(str(f.入库单号()))
                || !str(g.get("批号")).equals(str(f.批号()))) throw FinishLabelSource.changed();
        if (new BigDecimal(str(g.get("可打数量"))).signum()<0)
            throw new IllegalStateException("已打数量超过当前实收数量，请先核对入库单");
        if (!preview && !reprint && !complete(g))
            throw new IllegalArgumentException("请核对工单号、工单行号和实际批次号");
        Batch batch=reprint ? existing(f,g,user) : prepare(f,g,preview,user);
        var images=new ArrayList<Map<String,Object>>();
        boolean incomplete=preview && !complete(g);
        for (Box box:batch.boxes()) {
            String code=box.code();
            if (preview && qr && !incomplete)
                code="PREVIEW:"+carton(g,box.qty(),"00000000000000000000000000000000");
            images.add(Map.of("箱序号",box.seq(),"装箱数量",box.qty(),"箱码",preview ? "" : code,
                    "纸宽",paper.width,"纸高",paper.height,
                    "成品卡图",FinishCardRenderer.image(batch.card(),box.qty(),paper,qr && !incomplete ? code : null)));
        }
        Map<String,Object> result=new LinkedHashMap<>();
        result.put("打码单号",batch.no());
        result.put("张数",images.size());
        if (incomplete) result.put("预览提示","请核对工单号、工单行号和实际批次号");
        if (!queued || preview) {
            result.put("标签",images);
        } else {
            var job=Map.<String,Object>of("类型",TYPE,"标题","产品标示卡","工单号",g.get("工单号"),
                    "工单行号",g.get("工单行号"),"领料单号",batch.no(),"产品名称",batch.card().name(),
                    "规格型号",batch.card().spec(),"来源","finishLabel","标签",images);
            var answer=station.sendFinishLabels(job);
            if (!Boolean.TRUE.equals(answer.get("queued")))
                throw new IllegalStateException("未找到可用的成品打印站，请检查订阅或改用电脑本机打印");
            result.put("站点",answer.get("station"));
            result.put("在线",answer.get("online"));
            result.put("任务号",answer.get("taskId"));
        }
        return result;
    }

    private Batch prepare(Form f,Map<String,Object> g,boolean preview,String user) {
        if (!str(g.get("已打数量")).equals(str(f.已打数量()))) throw FinishLabelSource.changed();
        int quantity=quantity(f.本次数量()), perBox=quantity(f.每箱数量());
        if (BigDecimal.valueOf(quantity).compareTo(new BigDecimal(str(g.get("可打数量"))))>0)
            throw new IllegalStateException("本次打码数量不能超过可打数量");
        var counts=split(quantity,perBox);
        Card card=card(g,f);
        if (preview) {
            var sample=new ArrayList<Box>();
            sample.add(new Box(1,counts.getFirst(),""));
            if (!counts.getLast().equals(counts.getFirst())) sample.add(new Box(counts.size(),counts.getLast(),""));
            return new Batch("",card,sample);
        }
        String request=str(f.请求号());
        if (!request.matches("(?i)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"))
            throw new IllegalArgumentException("请刷新重试");
        if (!db.queryForList("SELECT id FROM dbo.wo_finish_label_head WHERE 请求号=?",request).isEmpty())
            throw new IllegalStateException("该操作已登记，请查看打码记录");
        String no="FC-"+UUID.randomUUID().toString().replace("-","").toUpperCase(Locale.ROOT);
        var now=LocalDateTime.now(FinishLabelSource.FACTORY);
        Integer previous=db.queryForObject("""
            SELECT ISNULL(MAX(d.箱序号),0) FROM dbo.wo_finish_label_head h
            JOIN dbo.wo_finish_label_detail d ON d.单据编号=h.单据编号
            WHERE h.入库单号=? AND h.产品编码=? AND h.批号=?
            """,Integer.class,g.get("入库单号"),g.get("产品编码"),g.get("批号"));
        db.update("""
            INSERT dbo.wo_finish_label_head(单据编号,请求号,入库单号,入库行id,工单号,工单行号,产品编码,产品名称,
                     批号,炭棒尺寸,炭棒日期,组装日期,每箱数量,本次数量,纸张,带二维码,asp_user1,asp_time1)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,no,request,g.get("入库单号"),f.行id(),g.get("工单号"),g.get("工单行号"),card.code(),card.name(),
                g.get("批号"),card.spec(),card.carbon(),card.assembly(),perBox,quantity,f.纸张(),
                !Boolean.FALSE.equals(f.带二维码()),user,now);
        var boxes=new ArrayList<Box>();
        for (int count:counts) {
            String id=UUID.randomUUID().toString().replace("-","").toUpperCase(Locale.ROOT);
            boxes.add(new Box(previous+boxes.size()+1,count,carton(g,count,id)));
        }
        db.batchUpdate("""
            INSERT dbo.wo_finish_label_detail(单据编号,箱序号,箱码,码文,装箱数量,asp_user1,asp_time1)
            VALUES(?,?,?,?,?,?,?)
            """,boxes.stream().map(b -> new Object[]{no,b.seq(),b.code().substring(b.code().lastIndexOf('@')+1),b.code(),b.qty(),user,now}).toList());
        return new Batch(no,card,boxes);
    }

    private Batch existing(Form f,Map<String,Object> g,String user) {
        String no=str(f.打码单号());
        if (no.isEmpty()) throw new IllegalArgumentException("请选择打码记录");
        var rows=source.boxes(g,no,str(f.箱码()));
        if (rows.isEmpty()) throw new IllegalArgumentException("没有匹配的打码记录");
        var h=rows.getFirst();
        var card=new Card(str(h.get("产品编码")),str(h.get("产品名称")),str(h.get("炭棒尺寸")),
                LocalDate.parse(str(h.get("炭棒日期"))),LocalDate.parse(str(h.get("组装日期"))));
        var boxes=rows.stream().map(x -> new Box((int)x.get("箱序号"),(int)x.get("装箱数量"),str(x.get("箱码")))).toList();
        db.batchUpdate("""
                UPDATE dbo.wo_finish_label_detail SET 打印次数=打印次数+1,asp_user2=?,asp_time2=SYSDATETIME()
                WHERE 单据编号=? AND COALESCE(码文,箱码)=? AND asp_cancel='N'
                """,boxes.stream().map(b -> new Object[]{user,no,b.code()}).toList());
        return new Batch(no,card,boxes);
    }
}
