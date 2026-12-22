"""复核现场配方未匹配档案的行，以及本次菜单与审批依赖。结果记录在本机。"""
from _units import root, server, query, DBS

if __name__ == '__main__':
    s = server()
    with (root / '_scratch/release-1218/bom-check.log').open('x', encoding='utf-8') as fp:
        for db in DBS:
            data = query(s,db,"""SELECT b.物料编号,b.单据编号,COUNT(i.id),COUNT(NULLIF(TRIM(b.单支含量g),''))
              FROM bs_mix_bom b LEFT JOIN bs_inv i ON i.存货编码=b.物料编号
              WHERE ISNULL(b.asp_cancel,'N')<>'Y' AND ISNULL(b.物料编号,'')<>N''
              GROUP BY b.物料编号,b.单据编号
              HAVING COUNT(CASE WHEN ISNULL(i.asp_cancel,'N')<>'Y' THEN NULLIF(TRIM(i.计量单位),'') END)=0;
              SELECT panel_code,CASE WHEN panel_name IN (N'来料检验要求',N'来料检验要求(系列)',N'来料检验要求（系列）',
                 N'检验数据记录明细表',N'检验数据记录明细表（自制）') THEN 1 ELSE 0 END
              FROM yj_panel WHERE panel_code IN ('QC_INSP_REQ','QC_INSP_REQ_SERIES','QC_INSP_REC_DETAIL','QC_SELF_INSP_REC_DETAIL');
              SELECT COUNT(*) FROM yj_field WHERE panel_code='RD_PROD_INFO'
                AND label IN (N'整体外径',N'整体内径',N'整体长度',N'炭棒外径',N'炭棒内径',N'炭棒长度',N'物料编号',N'物料名称',N'尺寸规格',N'数量');
              SELECT COUNT(*) FROM yj_schema_log WHERE script_name LIKE 'migrate-%-2026121[78].sql';
              SELECT COL_LENGTH('dbo.yj_form_approval','action'),COL_LENGTH('dbo.yj_form_approval','opinion'),
               COL_LENGTH('dbo.wo_semi_print','id'),COL_LENGTH('dbo.wo_mixing_list',N'重量单位');
              SELECT COUNT(*) FROM bs_inv WHERE ISNULL(asp_cancel,'N')<>'Y' AND 计量单位=N'g'
                 AND 存货编码 IN (SELECT DISTINCT 物料编码 FROM wo_pick_line WHERE ISNULL(asp_cancel,'N')<>'Y');""")
            print(db,data,sep='\n',file=fp,flush=True)
