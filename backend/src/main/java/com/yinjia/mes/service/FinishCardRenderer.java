package com.yinjia.mes.service;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.LocalDate;
import java.util.Base64;
import java.util.Map;

/** 标示卡共用一份黑白原稿。浏览器和打印代理只负责按指定毫米数分页、出纸。 */
public final class FinishCardRenderer {
    private FinishCardRenderer() {}

    public record Card(String code, String name, String spec, LocalDate carbon, LocalDate assembly) {}
    public enum Paper {
        SMALL(70, 50), LARGE(75, 100), WIDE(100, 75);

        public final int width;
        public final int height;
        Paper(int w, int h) { width=w; height=h; }
        public static Paper of(String value) {
            if ("70x50".equals(value)) return SMALL;
            if ("100x75".equals(value)) return WIDE;
            if ("75x100".equals(value)) return LARGE;
            throw new IllegalArgumentException("请选择标签纸尺寸");
        }
    }

    // 约 305 dpi。75×100 宽 75mm 沿走纸方向旋转，避免打印驱动自动缩小。
    private static final int PPM = 12;
    private static final String[] KEYS = {"编  号","名  称","炭棒尺寸","数  量","炭棒日期","组装日期"};

    public static String image(Card card, int count, Paper paper, String qr) {
        int w=paper.width*PPM, h=paper.height*PPM;
        var img = new BufferedImage(w,h,BufferedImage.TYPE_BYTE_BINARY);
        Graphics2D g = img.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0,0,w,h);
            if (w<h) { g.translate(w,0); g.rotate(Math.PI/2); }
            draw(g,Math.max(w,h),Math.min(w,h),card,count,qr);
            var out = new ByteArrayOutputStream();
            ImageIO.write(img,"png",out);
            return "data:image/png;base64," + Base64.getEncoder().encodeToString(out.toByteArray());
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("标示卡生成失败",ex);
        } finally {
            g.dispose();
        }
    }

    private static void draw(Graphics2D g, int w, int h, Card card, int count, String qr) throws Exception {
        int pad=w/27, top=h/6, row=(h-top-pad)/6, left=pad, right=w-pad, bottom=top+row*6;
        int split=left+(right-left)*30/100, qrX=right-(qr==null ? 0 : row*3);
        g.setColor(Color.BLACK);
        g.setStroke(new BasicStroke(Math.max(2,w/345)));
        // 纸面标题及六行使用客户的固定中文样张，界面语言不改变外箱标识。
        text(g,"产品标示卡",left,0,right-left,top,top*61/100,true,true);
        g.drawRect(left,top,right-left,6*row);
        g.drawLine(split,top,split,bottom);
        String[] vals={card.code,card.name,card.spec,count+"PCS/CTN",card.carbon.toString(),card.assembly.toString()};
        for (int i=0;i<6;i++) {
            int y=top+row*i;
            if (i>0) g.drawLine(left,y,i>3 ? qrX : right,y);
            text(g,KEYS[i],left,y,split-left,row,row*53/100,true,false);
            int end=i>=3 ? qrX : right;
            text(g,vals[i],split+10,y,end-split-18,row,row*56/100,i>=3,i==3);
        }
        if (qr!=null) {
            g.drawLine(qrX,top+3*row,qrX,bottom);
            int size=3*row-6;
            var matrix = new QRCodeWriter().encode(qr,BarcodeFormat.QR_CODE,size,size,
                    Map.of(EncodeHintType.CHARACTER_SET,"UTF-8",EncodeHintType.MARGIN,4,EncodeHintType.ERROR_CORRECTION,ErrorCorrectionLevel.M));
            for (int y=0;y<size;y++) for (int x=0;x<size;x++)
                if (matrix.get(x,y)) g.fillRect(qrX+3+x,top+row*3+3+y,1,1);
        }
    }

    /** 长品名优先缩字，仍放不下时折成两行。不得截掉编码或把文字压到二维码上。 */
    private static void text(Graphics2D g,String text,int x,int y,int w,int h,int max,boolean center,boolean bold) {
        for (int px=max;px>=20;px--) {
            Font font=new Font("Microsoft YaHei",bold ? Font.BOLD : Font.PLAIN,px);
            if (font.canDisplayUpTo(text)>=0) font=new Font(Font.SANS_SERIF,font.getStyle(),px);
            if (font.canDisplayUpTo(text)>=0) throw new IllegalStateException("服务器缺少标示卡所需字体");
            g.setFont(font);
            FontMetrics fm=g.getFontMetrics();
            if (fm.stringWidth(text)<=w-8 && fm.getAscent()+fm.getDescent()<=h-3) {
                line(g,text,x,y,w,h,center);
                return;
            }
            if (2*(fm.getAscent()+fm.getDescent())<=h-4) {
                int mid=text.offsetByCodePoints(0,text.codePointCount(0,text.length())/2);
                if (fm.stringWidth(text.substring(0,mid))<=w-8 && fm.stringWidth(text.substring(mid))<=w-8) {
                    line(g,text.substring(0,mid),x,y,w,h/2,center);
                    line(g,text.substring(mid),x,y+h/2,w,h/2,center);
                    return;
                }
            }
        }
        throw new IllegalArgumentException("内容太长，请选用大标签纸或核对品名和尺寸");
    }

    private static void line(Graphics2D g,String t,int x,int y,int w,int h,boolean center) {
        FontMetrics m=g.getFontMetrics();
        g.drawString(t,x+(center ? (w-m.stringWidth(t))/2 : 4),y+(h+m.getAscent()-m.getDescent())/2);
    }
}
