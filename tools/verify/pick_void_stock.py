"""离线复现作废领料单仍占用库存，执行扫码查询原文，仅适配 SQLite 方言。"""
import re
import sqlite3
from pathlib import Path

src = Path(__file__).resolve().parents[2] / "backend/src/main/java/com/yinjia/mes/controller/MobilePickController.java"
block = src.read_text(encoding="utf8").split("private List<Map<String, Object>> stockRows(", 1)[1]
query = block.split("String osql =", 1)[1].split(";", 1)[0]
sql = "".join(re.findall(r'"([^"]*)"', query)).replace("dbo.", "").replace("ISNULL(", "IFNULL(").replace("N'", "'")
db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE bd_material_out(单据编号,asp_cancel);
CREATE TABLE bl_material_out(单据编号,材料编码,仓库,批号,数量,asp_cancel);
CREATE TABLE yj_doc_status(panel_code,doc_no,canceled,shr);
INSERT INTO bd_material_out VALUES (8,'N'),(9,'N'),(10,'N');
INSERT INTO bl_material_out VALUES (8,'M','恒亿仓',NULL,5000,'N'),
 (9,'M','原料不良品仓',NULL,6,'N'),(9,'M','华北工控仓',NULL,4994,'N'),
 (10,'M','恒亿仓',NULL,5000,'N');
""")


def available():
    stock = {"恒亿仓": 9990, "原料不良品仓": 6, "华北工控仓": 5000}
    for warehouse, lot, qty in db.execute(sql, ("M",)):
        stock[warehouse] -= qty
    return sum(max(0, n) for n in stock.values())


assert available() == 6  # 尚未生成状态行的有效草稿
db.execute("INSERT INTO yj_doc_status SELECT 'MATERIAL_OUT',单据编号,'N',NULL FROM bd_material_out")
assert available() == 6
db.execute("UPDATE yj_doc_status SET canceled='Y' WHERE doc_no=10")
assert available() == 4996
db.execute("UPDATE yj_doc_status SET canceled='Y'")
assert available() == 14996
db.execute("UPDATE yj_doc_status SET canceled='N',shr='reviewer'")
assert available() == 14996
print("PASS")
