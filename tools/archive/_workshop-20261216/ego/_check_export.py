from decimal import Decimal
from collections import defaultdict, Counter
from pathlib import Path
import openpyxl
w=openpyxl.load_workbook(Path(__file__).parent / 'bom.xlsx',read_only=True,data_only=True)
summary, details, failures=[list(sheet.values)[1:] for sheet in w]
totals=defaultdict(Decimal)
lines=defaultdict(set)
for row in details:
    k=(row[0],row[1],row[15])
    totals[k]+=Decimal(str(row[14]))
    lines[k].add(row[28])
assert len(summary)==len(totals)>0
assert set(totals)=={(r[0],r[1],r[4]) for r in summary}
for row in summary:
    k=(row[0],row[1],row[4])
    assert abs(totals[k]-Decimal(str(row[5])))<=Decimal("0.00000001"),(k,totals[k],row[5])
    assert len(lines[k])==int(row[6]),(k,len(lines[k]),row[6])
print(len(summary),'组', len(details),'条明细逐行汇总及工单行去重校验通过',len(failures),'条异常', Counter(r[0] for r in failures))
