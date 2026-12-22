"""按工单行只读核对烧结工艺与混料配方信息，结果仅保留在本地。"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / '_release-169-20261218'))
from _units import server, root, query

if __name__ == '__main__':
    result = query(server(), 'HSDZ_MES', """DECLARE @prod nvarchar(100), @qty decimal(18,4);
    SELECT @prod=RTRIM(dm),@qty=pl_sl FROM plang WHERE pl_no='GD-2026-12-0007' AND pl_xc=1 AND ISNULL(asp_cancel,'N')<>'Y';
    SELECT @prod,@qty;
    SELECT b.单据编号,b.烧结类型,b.来源单号,b.版本号,b.理论最高灌料重量g,b.超额数量,b.物料编号,b.物料种类,b.添加比例,b.单支含量g,b.设计添加量,i.计量单位
    FROM bs_mix_bom b LEFT JOIN bs_inv i ON i.存货编码=b.物料编号 AND ISNULL(i.asp_cancel,'N')<>'Y'
    WHERE b.产品编号 IN (@prod,REPLACE(@prod,'**TB',''),REPLACE(REPLACE(@prod,'**TB',''),'-tb','')) AND ISNULL(b.asp_cancel,'N')<>'Y' AND ISNULL(b.状态,N'启用') <> N'停用' ORDER BY b.行序;
    SELECT label,col_name FROM yj_field WHERE panel_code='RD_MOLD_PROC' AND (label LIKE N'%物料%' OR label LIKE N'%添加%' OR label LIKE N'%公斤%' OR label LIKE N'%称%' OR label LIKE N'%混料%' OR label LIKE N'%精度%' OR label LIKE N'%灌料重量%' OR label LIKE N'%比例%' OR label LIKE N'%单据%');""")
    folder = root / '_scratch/ego-mix-time-20261218-1107'
    folder.mkdir(exist_ok=True, parents=True)
    (folder / 'recipe.log').write_text(result, encoding='utf8')
