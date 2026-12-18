"""按工单行只读核对烧结工艺与混料配方信息，结果仅保留在本地。"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / '_release-169-20261218'))
from _units import server, root, query

if __name__ == '__main__':
    result = query(server(), 'HSDZ_MES', """DECLARE @key sysname=(SELECT group_col FROM yj_panel WHERE panel_code='RD_MOLD_PROC'),
        @req sysname=(SELECT TOP(1) col_name FROM yj_field WHERE panel_code='RD_MOLD_PROC' AND label=N'配料要求'),
        @code sysname=(SELECT TOP(1) col_name FROM yj_field WHERE panel_code='RD_MOLD_PROC' AND label=N'物料编号'),
        @ratio sysname=(SELECT TOP(1) col_name FROM yj_field WHERE panel_code='RD_MOLD_PROC' AND label=N'实际添加比例'),
        @content sysname=(SELECT TOP(1) col_name FROM yj_field WHERE panel_code='RD_MOLD_PROC' AND label=N'单支物料含量');
    DECLARE @sql nvarchar(max)=N'SELECT CONVERT(varchar(max),CONVERT(varbinary(max),CAST('+QUOTENAME(@req)+N' AS nvarchar(max))),2) FROM rd_mold_proc_head WHERE '+QUOTENAME(@key)+N'=@n;
        SELECT '+QUOTENAME(@code)+','+QUOTENAME(@ratio)+','+QUOTENAME(@content)+N' FROM rd_mold_proc_detail WHERE '+QUOTENAME(@key)+N'=@n AND ISNULL(asp_cancel,''N'')<>''Y'' AND '+QUOTENAME(@code)+N' IS NOT NULL';
    EXEC sp_executesql @sql,N'@n nvarchar(80)',@n='MP-2026-12-0156';""")
    folder = root / '_scratch/ego-mix-time-20261218-1107'
    folder.mkdir(exist_ok=True, parents=True)
    (folder / 'sinter.log').write_text(result, encoding='utf8')
