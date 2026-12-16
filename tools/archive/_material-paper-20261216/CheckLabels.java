import com.yinjia.mes.service.FinishCardRenderer;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.awt.image.BufferedImage;
import java.io.*;
import java.time.LocalDate;
import java.util.Base64;
import javax.imageio.ImageIO;

class CheckLabels {
    static String decode(BufferedImage img) throws Exception {
        int w = img.getWidth(), h = img.getHeight();
        var src = new RGBLuminanceSource(w,h,img.getRGB(0,0,w,h,null,0,w));
        return new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(src))).getText();
    }

    public static void main(String[] args) throws Exception {
        var date = LocalDate.of(2026,12,16);
        var card = new FinishCardRenderer.Card("CB-001","产品样例","10x20x30",date,date);
        for (var key : new String[]{"100x75","75x100","70x50"}) {
            var paper = FinishCardRenderer.Paper.of(key);
            for (String qr : new String[]{"TEST-ABC001",null}) {
                String data = FinishCardRenderer.image(card,25,paper,qr);
                byte[] raw = Base64.getDecoder().decode(data.substring(data.indexOf(',')+1));
                var img = ImageIO.read(new ByteArrayInputStream(raw));
                if (img.getWidth()!=12*paper.width || img.getHeight()!=12*paper.height) throw new AssertionError(key);
                System.out.println(key + " " + img.getWidth() + "x" + img.getHeight() + " QR=" + (qr!=null));
            }
        }
        for(String path:args) {
            var name = new File(path).getName();
            var code = decode(ImageIO.read(new File(path)));
            int index = Integer.parseInt(name.substring(name.length()-5,name.length()-4));
            String expected = name.startsWith("product") ? "0@CB-00"+index+"@261216-0"+index+"@"+index*25 :
                name.startsWith("location") ? "CK01@KW-00"+index : "M-00"+index+"|B-00"+index+"@25";
            if (!expected.equals(code)) throw new AssertionError(name+" "+code);
        }
        System.out.println("Decoded "+args.length+" QR images");
    }
}