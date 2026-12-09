# dump db=HSDZ_MES
PANEL	PURCHASE_IN	采购入库单	Purchase Receiving Order	库存核算	doc	bd_purchase_in	bl_purchase_in	单据编号	单据日期	PI	50	items	WMS管理
PANEL	QC_INSP	来料检验单	null	采购管理	doc	qc_insp	qc_insp_detail	单据编号	单据日期	IJ	20	items	品质管理
PANEL	QC_RECV	送料暂收单	Temporary Material Receipt	库存核算	doc	sl_recv	sl_recv_detail	单据编号	单据日期	SL	20	items	WMS管理
PANEL	QC_RETURN	暂收退回单	null	采购管理	doc	qc_return	qc_return_detail	单据编号	单据日期	TH	20	items	WMS管理

===== QC_RECV =====
-- yj_field (place, seq)
FIELD	detail	10	单号	单据编号	文本	150	---V		GFDA	mc	mc					15813
FIELD	detail	30	采购单号	采购单号	参照	140	E--V		PU_ORDER	单据编号	单据编号					15817
FIELD	detail	40	采购订单行号	采购订单行号	文本	110	E--V		GFDA	mc	mc					15819
FIELD	detail	50	物料名称	物料名称	参照	160	E--V		INV	存货名称	存货名称					15821
FIELD	detail	60	规格型号	规格型号	文本	140	E--V		GFDA	mc	mc					15822
FIELD	detail	70	批次号	批次号	文本	150	---V									15825
FIELD	detail	80	物料描述	物料描述	文本	200	E--V		GFDA	mc	mc					15826
FIELD	detail	90	单价	单价	小数	90	E--V		GFDA	mc	mc					15828
FIELD	detail	100	数量	数量	小数	100	E--V		GFDA	mc	mc					15831
FIELD	detail	110	计量单位	计量单位	文本	90	E--V		GFDA	mc	mc					15833
FIELD	detail	110	赠品数量	赠品数量	小数	100	E--V							Gift Qty		15834
FIELD	detail	120	数量2	数量2	小数	90	E--V		GFDA	mc	mc					15836
FIELD	detail	130	计量单位2	计量单位2	文本	90	E--V		GFDA	mc	mc					15837
FIELD	detail	140	金额	金额	小数	100	E--V		GFDA	mc	mc					15840
FIELD	detail	150	日期	日期	日期	110	E--V		GFDA	mc	mc					15842
FIELD	detail	160	税率%	税率%	小数	80	E--V		GFDA	mc	mc					15844
FIELD	detail	170	含税单价	含税单价	小数	100	E--V		GFDA	mc	mc					15846
FIELD	detail	180	税额	税额	小数	90	E--V		GFDA	mc	mc					15848
FIELD	detail	190	含税金额	含税金额	小数	100	E--V		GFDA	mc	mc					15850
FIELD	detail	200	折扣	折扣	小数	80	E-H-		GFDA	mc	mc					15852
FIELD	detail	210	供应商	供应商	参照	160	E-H-		GFDA	mc	mc					15853
FIELD	detail	220	入库数量	入库数量	小数	100	E-H-		GFDA	mc	mc					15855
FIELD	detail	230	入库单号	入库单号	文本	130	E-H-		GFDA	mc	mc					15857
FIELD	detail	240	领料单号	领料单号	文本	130	E-H-		GFDA	mc	mc					15859
FIELD	detail	250	结案	结案	下拉框	80	E-H-		GFDA	mc	mc		SELECT v FROM (VALUES (N'是'),(N'否')) AS t(v)			15861
FIELD	detail	260	税别代码	税别代码	文本	100	E-H-		GFDA	mc	mc					15862
FIELD	detail	270	税别说明	税别说明	文本	120	E-H-		GFDA	mc	mc					15863
FIELD	detail	280	总金额	总金额	小数	100	E-H-		GFDA	mc	mc					15864
FIELD	detail	290	订单号	订单号	参照	140	E-H-		SO_ORDER	单据编号	单据编号					15865
FIELD	detail	300	箱数	箱数	小数	80	E-H-		GFDA	mc	mc					15866
FIELD	detail	310	部门	部门	参照	100	E-H-		DEPT	部门名称	部门名称					15867
FIELD	detail	320	部门名称	部门名称	文本	100	E-H-		GFDA	mc	mc					15868
FIELD	detail	330	折扣%	折扣%	小数	80	E--V		GFDA	mc	mc					15869
FIELD	detail	340	预计到货日期	预计到货日期	日期	120	E--V		GFDA	mc	mc					15870
FIELD	detail	350	备注	备注	文本	200	E--V		GFDA	mc	mc					15871
FIELD	detail	360	现存量	现存量	小数	90	---V		GFDA	mc	mc			Current inventory		15872
FIELD	detail	370	仓库	仓库	文本	120	E--V		GFDA	mc	mc					15873
FIELD	detail	375	仓位	仓位编码	参照	120	E--V		WHLOC	仓位编码	仓位编码	仓库=$仓库		Bin		15874
FIELD	detail	376	仓位名称	仓位名称	文本	120	E-H-									15875
FIELD	detail	377	仓位id	仓位id	文本	120	E-H-									15876
FIELD	detail	380	折扣金额	折扣金额	小数	100	E-H-		GFDA	mc	mc					15877
FIELD	detail	400	发货数量	发货数量	小数	100	E-H-		GFDA	mc	mc					15879
FIELD	detail	410	剩余数量	剩余数量	小数	100	E-H-		GFDA	mc	mc					15880
FIELD	detail	420	退料数量	退料数量	小数	100	E-H-		GFDA	mc	mc					15881
FIELD	detail	430	报废数量	报废数量	小数	100	E-H-		GFDA	mc	mc					15882
FIELD	detail	440	制单号	制单号	文本	130	E-H-		GFDA	mc	mc					15883
FIELD	detail	450	品质复核人	品质复核人	参照	100	E-H-		EMP	员工名称	员工名称					15884
FIELD	detail	460	品质复核时间	品质复核时间	文本	140	E-H-		GFDA	mc	mc					15885
FIELD	header	60	金额	金额	小数	100	E-H-		GFDA	mc	mc					15823
FIELD	header	70	税额	税额	小数	100	E-H-		GFDA	mc	mc					15824
FIELD	header	80	总金额	总金额	小数	100	E-H-		GFDA	mc	mc					15827
FIELD	header	100	部门	部门	参照	120	E--V		DEPT	部门名称	部门名称					15830
FIELD	header	120	部门名称	部门名称	文本	120	E-H-		GFDA	mc	mc					15835
FIELD	header	140	数量	数量	小数	100	E-H-		GFDA	mc	mc					15839
FIELD	header	150	附件1	附件1	附件	220	E--V		GFDA	mc	mc					15841
FIELD	header	160	附件2	附件2	附件	220	E--V		GFDA	mc	mc					15843
FIELD	header	170	附件3	附件3	附件	220	E--V		GFDA	mc	mc					15845
FIELD	header	180	附件4	附件4	附件	220	E--V		GFDA	mc	mc					15847
FIELD	header	190	附件5	附件5	附件	220	E--V		GFDA	mc	mc					15849
FIELD	header	200	附件6	附件6	附件	220	E--V		GFDA	mc	mc					15851
FIELD	header	220	审核人	审核人	参照	100	---V		EMP	员工名称	员工名称					15856
FIELD	header	230	审核时间	审核时间	文本	140	---V		GFDA	mc	mc					15858
FIELD	header	240	批次键	批次键	整数	80	--H-		GFDA	mc	mc					15860
FIELD	query,detail	20	物料编码	物料编码	参照	130	ER-V		INV	存货编码	存货名称					15815
FIELD	query,detail	390	条码	条码	文本	140	E-H-		GFDA	mc	mc					15878
FIELD	query,header	10	单号	单据编号	文本	140	-R-V		GFDA	mc	mc					15812
FIELD	query,header	20	单据日期	单据日期	日期	120	ER-V		GFDA	mc	mc					15814
FIELD	query,header	30	业务员	业务员	参照	100	E--V		EMP	员工名称	员工名称					15816
FIELD	query,header	40	供应商代码	供应商代码	参照	130	E--V		GFDA	dm	mc					15818
FIELD	query,header	50	供应商	供应商	参照	180	E--V		GFDA	mc	mc					15820
FIELD	query,header	90	来料性质	来料性质	文本	110	E--V		GFDA	mc	mc					15829
FIELD	query,header	110	仓库	仓库	参照	150	E-H-		WH	仓库名称	仓库名称					15832
FIELD	query,header	130	批次号	批次号	文本	160	E--V									15838
FIELD	query,header	210	采购订单号	采购订单号	文本	150	E--V		GFDA	mc	mc					15854
-- config.json -> (空;运行时配置由 PanelConfigService 现算)
COL	sl_recv	id	int(4)	NOT NULL	
COL	sl_recv	单据编号	nvarchar(120)	NOT NULL	
COL	sl_recv	单据日期	nvarchar(40)	null	
COL	sl_recv	业务员	nvarchar(100)	null	
COL	sl_recv	供应商代码	nvarchar(200)	null	
COL	sl_recv	供应商	nvarchar(400)	null	
COL	sl_recv	部门	nvarchar(200)	null	
COL	sl_recv	部门名称	nvarchar(200)	null	
COL	sl_recv	数量	decimal(9)	null	
COL	sl_recv	附件1	nvarchar(1000)	null	
COL	sl_recv	附件2	nvarchar(1000)	null	
COL	sl_recv	附件3	nvarchar(1000)	null	
COL	sl_recv	附件4	nvarchar(1000)	null	
COL	sl_recv	附件5	nvarchar(1000)	null	
COL	sl_recv	附件6	nvarchar(1000)	null	
COL	sl_recv	备注	nvarchar(1000)	null	
COL	sl_recv	单据状态	nvarchar(20)	NOT NULL	
COL	sl_recv	审核人	nvarchar(100)	null	
COL	sl_recv	审核时间	nvarchar(60)	null	
COL	sl_recv	审批人	nvarchar(100)	null	
COL	sl_recv	审批时间	nvarchar(60)	null	
COL	sl_recv	asp_user1	nvarchar(100)	null	
COL	sl_recv	asp_time1	datetime2(8)	null	
COL	sl_recv	asp_user2	nvarchar(100)	null	
COL	sl_recv	asp_time2	datetime2(8)	null	
COL	sl_recv	asp_cancel	char(1)	null	
COL	sl_recv	采购订单号	nvarchar(1000)	null	来源采购订单号(链路带入,转ERP 用)
COL	sl_recv	批次号	nvarchar(100)	null	送料批次号:**纯日期 yyyyMMdd**(如 20261019;2026-10-19 用户口径「改回采用日期的方式,不再是供应商+日期」)。采购订单→送料暂收单生单那一刻写入,下游检验/入库/退回逐站继承;同一天所有批次共号(不唯一、不带序号);仅本单草稿态单头可人工改,审核后整链只读;明细行随单头一致。历史号(如 XH-20261019 / YJ-…)原样保留
COL	sl_recv	来料性质	nvarchar(100)	null	来料性质(免检/检验、来料/退料的分流依据;参照库品检系字段)
COL	sl_recv	仓库	nvarchar(200)	null	仓库(暂收目标仓,参照仓库档案 WH,存仓库名称)
COL	sl_recv	金额	decimal(9)	null	金额(头汇总,未税金额合计)
COL	sl_recv	税额	decimal(9)	null	税额(头汇总)
COL	sl_recv	总金额	decimal(9)	null	总金额(头汇总,含税金额合计)
COL	sl_recv	批次键	int(4)	null	批次键:批次台账 yj_doc_batch.id;采购入库单审核时顺键回填本单批次号,取号前为空
COL	sl_recv	备用1	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用2	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用3	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用4	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用5	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用6	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用7	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用8	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用9	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用10	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用11	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用12	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用13	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用14	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用15	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用16	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用17	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用18	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用19	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv	备用20	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	id	int(4)	NOT NULL	
COL	sl_recv_detail	单据编号	nvarchar(120)	NOT NULL	
COL	sl_recv_detail	物料编码	nvarchar(200)	null	
COL	sl_recv_detail	物料名称	nvarchar(400)	null	
COL	sl_recv_detail	规格型号	nvarchar(400)	null	规格型号(2026-09-21 由「型号」更名:全链统一为规格型号,与采购订单/检验单/入库单/退料单同名直通)
COL	sl_recv_detail	物料描述	nvarchar(1000)	null	
COL	sl_recv_detail	数量	decimal(9)	null	
COL	sl_recv_detail	日期	nvarchar(40)	null	
COL	sl_recv_detail	供应商	nvarchar(400)	null	
COL	sl_recv_detail	单价	decimal(9)	null	
COL	sl_recv_detail	折扣	decimal(9)	null	
COL	sl_recv_detail	金额	decimal(9)	null	
COL	sl_recv_detail	备注	nvarchar(1000)	null	
COL	sl_recv_detail	采购单号	nvarchar(120)	null	
COL	sl_recv_detail	入库数量	decimal(9)	null	
COL	sl_recv_detail	入库单号	nvarchar(120)	null	
COL	sl_recv_detail	领料单号	nvarchar(120)	null	
COL	sl_recv_detail	结案	nvarchar(20)	null	
COL	sl_recv_detail	税别代码	nvarchar(80)	null	
COL	sl_recv_detail	税别说明	nvarchar(200)	null	
COL	sl_recv_detail	税额	decimal(9)	null	
COL	sl_recv_detail	总金额	decimal(9)	null	
COL	sl_recv_detail	订单号	nvarchar(120)	null	
COL	sl_recv_detail	箱数	decimal(9)	null	
COL	sl_recv_detail	部门	nvarchar(200)	null	
COL	sl_recv_detail	部门名称	nvarchar(200)	null	
COL	sl_recv_detail	asp_user1	nvarchar(100)	null	
COL	sl_recv_detail	asp_time1	datetime2(8)	null	
COL	sl_recv_detail	asp_user2	nvarchar(100)	null	
COL	sl_recv_detail	asp_time2	datetime2(8)	null	
COL	sl_recv_detail	asp_cancel	char(1)	null	
COL	sl_recv_detail	采购订单行号	nvarchar(1000)	null	对应采购订单行号(链路带入)
COL	sl_recv_detail	计量单位	nvarchar(100)	null	
COL	sl_recv_detail	批次号	nvarchar(100)	null	送料批次号(采购订单分批送料:批次号=采购订单号+3位序号;由生单自动生成,贯通暂收/检验/入库/退回)
COL	sl_recv_detail	发货数量	decimal(9)	null	发货数量(供应商实际发货量,与暂收量/入库量比对)
COL	sl_recv_detail	剩余数量	decimal(9)	null	剩余数量(本行暂收后可入库/退回的余量;参照库存储式字段)
COL	sl_recv_detail	退料数量	decimal(9)	null	退料数量(与暂收退回单互证)
COL	sl_recv_detail	报废数量	decimal(9)	null	报废数量(不合格中作报废处理的部分)
COL	sl_recv_detail	条码	nvarchar(200)	null	条码(材料二维码/供应商标签条码,扫码收货与批号追溯用)
COL	sl_recv_detail	制单号	nvarchar(120)	null	制单号(制单来源编号留痕;参照库同名字段,语义待业务确认)
COL	sl_recv_detail	折扣金额	decimal(9)	null	折扣金额(折让金额;与折扣率列分列)
COL	sl_recv_detail	品质复核人	nvarchar(100)	null	品质复核人(参照职员档案 EMP)
COL	sl_recv_detail	品质复核时间	nvarchar(60)	null	品质复核时间(参照库同族字段另有「品质审核时间」)
COL	sl_recv_detail	数量2	decimal(9)	null	辅助数量(采购订单行同名带入)
COL	sl_recv_detail	计量单位2	nvarchar(200)	null	辅助计量单位(采购订单行同名带入)
COL	sl_recv_detail	税率%	decimal(9)	null	税率(采购订单行同名带入)
COL	sl_recv_detail	含税单价	decimal(9)	null	含税单价(采购订单行同名带入)
COL	sl_recv_detail	含税金额	decimal(9)	null	含税金额(采购订单行同名带入)
COL	sl_recv_detail	折扣%	decimal(9)	null	折扣率(采购订单行同名带入)
COL	sl_recv_detail	预计到货日期	date(3)	null	预计到货日期(采购订单行同名带入)
COL	sl_recv_detail	现存量	decimal(9)	null	现存量(采购订单行同名带入,默认隐藏)
COL	sl_recv_detail	仓库	nvarchar(200)	null	仓库(采购订单行同名带入,行级仓库沿链 暂收→检验→入库 贯通)
COL	sl_recv_detail	备用1	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用2	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用3	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用4	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用5	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用6	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用7	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用8	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用9	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用10	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用11	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用12	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用13	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用14	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用15	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用16	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用17	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用18	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用19	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	备用20	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	sl_recv_detail	仓位编码	nvarchar(400)	null	送料暂收行的仓位编码(界面显示名「仓位」)。由采购订单生单时按行预填;参照仓位档案 WHLOC,按本行仓库级联。
COL	sl_recv_detail	仓位名称	nvarchar(800)	null	送料暂收行的仓位名称(隐藏辅助列,参照回写用,与采购入库行同构)。
COL	sl_recv_detail	仓位id	nvarchar(2000)	null	送料暂收行的仓位id(隐藏辅助列,参照回写/反查用)。
COL	sl_recv_detail	赠品数量	decimal(9)	null	赠品数量:该行数量里属于赠品的份额(赠品不计价,单价与金额恒为 0)。判定口径 = 有采购订单号 + 采购订单行号 0 + 单价 0,与销售出库同一口径。

===== QC_INSP =====
-- yj_field (place, seq)
FIELD	detail	20	物料名称	物料名称	参照	160	E--V		INV	存货名称	存货名称			Material Name		15755
FIELD	detail	30	规格型号	规格型号	文本	140	E--V		GFDA	mc	mc			Specification		15756
FIELD	detail	40	采购订单行号	采购订单行号	文本	110	E--V		GFDA	mc	mc					15759
FIELD	detail	41	采购单号	采购单号	文本	140	---V							Src PO No.		15760
FIELD	detail	50	单位	单位	参照	70	E-H-		UOM	计量单位名称	计量单位名称			UOM		15761
FIELD	detail	60	单价	单价	小数	100	E--V		GFDA	mc	mc			Unit Price		15763
FIELD	detail	70	计量单位	计量单位	参照	90	E--V		UOM	计量单位名称	计量单位名称			Unit of measurement		15766
FIELD	detail	80	送检数量	送检数量	小数	100	E--V		GFDA	mc	mc					15767
FIELD	detail	85	赠品数量	赠品数量	小数	100	E--V							Gift Qty		15769
FIELD	detail	90	合格数量	合格数量	小数	100	ER-V		GFDA	mc	mc					15770
FIELD	detail	100	不合格数量	不合格数量	小数	100	E--V		GFDA	mc	mc					15772
FIELD	detail	105	不合格率	不合格率	文本	90	---V							Defect Rate		16112
FIELD	detail	106	是否全部入库	是否全部入库	下拉框	110	E--V						SELECT v FROM (VALUES (N'是'),(N'否')) AS t(v)	Receive All		16113
FIELD	detail	110	报废数量	报废数量	小数	100	E-H-		GFDA	mc	mc					15775
FIELD	detail	120	损耗	损耗	小数	90	E--V		GFDA	mc	mc					15777
FIELD	detail	130	损耗率	损耗率	小数	90	E--V		GFDA	mc	mc					15779
FIELD	detail	140	生产日期	生产日期	日期	120	E--V		GFDA	mc	mc					15781
FIELD	detail	150	批次号	批次号	文本	150	---V									15783
FIELD	detail	160	处置方式	处置方式	下拉框	100	E-H-		GFDA	mc	mc		SELECT v FROM (VALUES (N'入库'),(N'退货'),(N'让步入库')) AS t(v)			15784
FIELD	detail	180	成品编号	成品编号	文本	130	E-H-		GFDA	mc	mc					15788
FIELD	detail	190	物料描述	物料描述	文本	160	E-H-		GFDA	mc	mc					15790
FIELD	detail	200	箱数	箱数	小数	80	E-H-		GFDA	mc	mc					15792
FIELD	detail	210	日期	日期	文本	100	E-H-		GFDA	mc	mc			Date		15794
FIELD	detail	220	结案	结案	文本	80	E-H-		GFDA	mc	mc					15796
FIELD	detail	230	部门	部门	参照	100	E-H-		DEPT	部门名称	部门名称			Department		15798
FIELD	detail	250	部门名称	部门名称	文本	100	E-H-		GFDA	mc	mc			Department Name		15802
FIELD	detail	260	入库单号	入库单号	文本	130	---V		GFDA	mc	mc			Receipt No.		15804
FIELD	detail	265	现存量	现存量	小数	100	--H-							Current inventory		15805
FIELD	detail	270	仓库代码	仓库代码	文本	120	E--V		GFDA	mc	mc			Warehouse Code		15807
FIELD	detail	275	仓位	仓位编码	参照	120	E--V		WHLOC	仓位编码	仓位编码	仓库=$仓库代码		Bin		15808
FIELD	detail	276	仓位名称	仓位名称	文本	120	E-H-									15809
FIELD	detail	277	仓位id	仓位id	文本	120	E-H-									15810
FIELD	header	30	业务员	业务员	参照	100	E--V		EMP	员工名称	员工名称			Salesperson		15757
FIELD	header	90	部门	部门	参照	140	E--V		DEPT	部门名称	部门名称					15771
FIELD	header	100	部门编码	部门编码	参照	140	E--V		DEPT	部门编码	部门名称					15773
FIELD	header	110	检验员	检验员	参照	100	E--V		EMP	员工名称	员工名称					15774
FIELD	header	120	检验日期	检验日期	日期	120	E--V		GFDA	mc	mc					15776
FIELD	header	140	检验方案	检验方案	参照	140	E--V		QC_PLAN	方案名称	方案名称			Inspection Plan		15780
FIELD	header	160	检验类型	检验类型	下拉框	100	E--V		GFDA	mc	mc		SELECT v FROM (VALUES (N'全检'),(N'抽检'),(N'免检')) AS t(v)			15785
FIELD	header	180	附件1	附件1	附件	220	E--V		GFDA	mc	mc					15789
FIELD	header	190	附件2	附件2	附件	220	E--V		GFDA	mc	mc					15791
FIELD	header	200	附件3	附件3	附件	220	E--V		GFDA	mc	mc					15793
FIELD	header	210	附件4	附件4	附件	220	E--V		GFDA	mc	mc					15795
FIELD	header	220	附件5	附件5	附件	220	E--V		GFDA	mc	mc					15797
FIELD	header	230	附件6	附件6	附件	220	E--V		GFDA	mc	mc					15799
FIELD	header	240	备注	备注	文本	220	E--V		GFDA	mc	mc			Remark		15800
FIELD	header	260	审核人	审核人	参照	90	---V		EMP	员工名称	员工名称			Approved by		15803
FIELD	header	270	审核时间	审核时间	文本	140	---V		GFDA	mc	mc			Approved at		15806
FIELD	header	280	批次键	批次键	整数	80	--H-		GFDA	mc	mc					15811
FIELD	query,detail	10	物料编码	物料编码	参照	120	ER-V		INV	存货编码	存货名称			Material Code		15753
FIELD	query,detail	170	条码	条码	文本	140	E-H-		GFDA	mc	mc					15787
FIELD	query,header	10	单据编号	单据编号	文本	140	-R-V		GFDA	mc	mc			Document Number		15752
FIELD	query,header	20	单据日期	单据日期	日期	120	ER-V		GFDA	mc	mc			Document Date		15754
FIELD	query,header	40	暂收单号	暂收单号	参照	140	E--V		QC_RECV	单号	单号					15758
FIELD	query,header	50	采购订单号	采购订单号	文本	150	E--V		GFDA	mc	mc			Purchase Order Number		15762
FIELD	query,header	60	批次号	批次号	文本	160	---V									15764
FIELD	query,header	70	供应商	供应商	参照	180	E--V		GFDA	mc	mc			Vendor		15765
FIELD	query,header	80	供应商代码	供应商代码	文本	130	E--V		GFDA	dm	mc					15768
FIELD	query,header	130	检验编号	检验编号	文本	130	E--V		GFDA	mc	mc					15778
FIELD	query,header	150	执行标准	执行标准	文本	180	E--V		GFDA	mc	mc					15782
FIELD	query,header	170	总结论	总结论	下拉框	100	E--V		GFDA	mc	mc		SELECT v FROM (VALUES (N'合格'),(N'不合格'),(N'让步接收')) AS t(v)			15786
FIELD	query,header	240	单据状态	单据状态	文本	90	--H-		GFDA	mc	mc			Doc status		15801
-- config.json -> (空;运行时配置由 PanelConfigService 现算)
COL	qc_insp	id	int(4)	NOT NULL	
COL	qc_insp	单据编号	nvarchar(120)	NOT NULL	单号(面板字段列)
COL	qc_insp	单据日期	nvarchar(40)	null	
COL	qc_insp	暂收单号	nvarchar(120)	null	
COL	qc_insp	供应商	nvarchar(400)	null	
COL	qc_insp	检验员	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	检验日期	nvarchar(40)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	检验方案	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	总结论	nvarchar(40)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	备注	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	单据状态	nvarchar(20)	NOT NULL	
COL	qc_insp	审核人	nvarchar(100)	null	审核人(流程)(面板字段列)
COL	qc_insp	审核时间	nvarchar(60)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	审批人	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	审批时间	nvarchar(60)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	asp_user1	nvarchar(100)	null	
COL	qc_insp	asp_time1	datetime2(8)	null	
COL	qc_insp	asp_user2	nvarchar(100)	null	
COL	qc_insp	asp_time2	datetime2(8)	null	
COL	qc_insp	asp_cancel	char(1)	null	
COL	qc_insp	业务员	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	供应商代码	nvarchar(100)	null	
COL	qc_insp	部门	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	部门名称	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	数量	float(8)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp	采购订单号	nvarchar(1000)	null	来源采购订单号(链路带入)
COL	qc_insp	附件1	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_insp	附件2	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_insp	附件3	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_insp	附件4	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_insp	附件5	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_insp	附件6	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_insp	批次号	nvarchar(100)	null	送料批次号:**纯日期 yyyyMMdd**(如 20261019;2026-10-19 口径,不再拼供应商编码),由暂收单生单时定稿并逐站继承;明细行随单头一致,只读
COL	qc_insp	检验编号	nvarchar(120)	null	检验编号(单据级检验流水号,与单据编号 IJ 分离;参照库品检系同名字段)
COL	qc_insp	执行标准	nvarchar(400)	null	执行标准(检验依据文本;检验方案 QC_PLAN 缺失时的兜底)
COL	qc_insp	检验类型	nvarchar(100)	null	检验类型(全检/抽检/免检;与检验方案的检验方式语义重叠,可留空)
COL	qc_insp	批次键	int(4)	null	批次键:批次台账 yj_doc_batch.id;由送料暂收单逐站带下,采购入库单审核时顺键回填批次号
COL	qc_insp	备用1	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用2	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用3	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用4	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用5	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用6	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用7	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用8	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用9	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用10	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用11	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用12	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用13	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用14	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用15	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用16	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用17	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用18	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用19	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	备用20	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp	部门编码	nvarchar(200)	null	部门编码(表头,2026-10-05 补:参照部门档案 bs_dept 的 部门编码,选部门时随参照带回;转 ERP 取 dept_number 用)
COL	qc_insp_detail	id	int(4)	NOT NULL	
COL	qc_insp_detail	单据编号	nvarchar(120)	NOT NULL	单号(面板字段列)
COL	qc_insp_detail	物料编码	nvarchar(200)	null	
COL	qc_insp_detail	物料名称	nvarchar(400)	null	
COL	qc_insp_detail	规格型号	nvarchar(400)	null	
COL	qc_insp_detail	单位	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	送检数量	decimal(9)	null	
COL	qc_insp_detail	合格数量	decimal(9)	null	
COL	qc_insp_detail	不合格数量	decimal(9)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	处置方式	nvarchar(40)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	批号	nvarchar(60)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	备注	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	asp_user1	nvarchar(100)	null	
COL	qc_insp_detail	asp_time1	datetime2(8)	null	
COL	qc_insp_detail	asp_user2	nvarchar(100)	null	
COL	qc_insp_detail	asp_time2	datetime2(8)	null	
COL	qc_insp_detail	asp_cancel	char(1)	null	
COL	qc_insp_detail	型号	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	数量	float(8)	null	
COL	qc_insp_detail	仓库代码	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	物料描述	nvarchar(2000)	null	物料描述(送料暂收单同步)
COL	qc_insp_detail	箱数	float(8)	null	箱数(送料暂收单同步)
COL	qc_insp_detail	日期	nvarchar(80)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	结案	nvarchar(40)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	部门	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	部门名称	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_insp_detail	入库单号	nvarchar(100)	null	生成的采购入库单号(审核生单回填,作废释放置空)
COL	qc_insp_detail	不良数量	decimal(9)	null	不良数量(计算列=不合格数量,退料生单只读)
COL	qc_insp_detail	采购订单行号	nvarchar(1000)	null	对应采购订单行号(链路带入)
COL	qc_insp_detail	计量单位	nvarchar(100)	null	
COL	qc_insp_detail	单价	decimal(9)	null	
COL	qc_insp_detail	批次号	nvarchar(100)	null	送料批次号(采购订单分批送料:批次号=采购订单号+3位序号;由生单自动生成,贯通暂收/检验/入库/退回)
COL	qc_insp_detail	报废数量	decimal(9)	null	报废数量(不合格中作报废处理的部分,与退供应商分开记账)
COL	qc_insp_detail	损耗	decimal(9)	null	损耗(检验过程损耗数量)
COL	qc_insp_detail	损耗率	decimal(9)	null	损耗率(损耗/送检数量,按 0~1 小数存)
COL	qc_insp_detail	条码	nvarchar(200)	null	条码(材料二维码/供应商标签条码,扫码全检的载体)
COL	qc_insp_detail	成品编号	nvarchar(120)	null	成品编号(件级成品/半成品编号,供扫码追溯)
COL	qc_insp_detail	生产日期	nvarchar(40)	null	生产日期(供应商生产/制造日期)
COL	qc_insp_detail	特采	bit(1)	NOT NULL	特采(已停用 2026-12-02 起):让步接收不再由系统判定 —— 客户直接把数量填进「合格数量」即可,检验单审核按数量分流入库;本列仅留档历史数据,新代码不得再读写
COL	qc_insp_detail	备用1	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用2	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用3	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用4	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用5	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用6	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用7	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用8	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用9	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用10	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用11	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用12	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用13	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用14	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用15	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用16	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用17	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用18	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用19	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	备用20	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_insp_detail	抽样方案	nvarchar(200)	null	抽样方案(来料检验抽检规则,如 GB/T 2828.1 一般检验水平 II)
COL	qc_insp_detail	品质复核人	nvarchar(100)	null	品质复核人(参照职员档案 EMP,检验完成后复核签字的责任人)
COL	qc_insp_detail	品质复核时间	nvarchar(60)	null	品质复核时间(本地墙钟,与品质复核人成对)
COL	qc_insp_detail	业务员	nvarchar(100)	null	业务员(供应商侧对接的业务人员,参照职员档案 EMP)
COL	qc_insp_detail	现存量	decimal(9)	null	现存量(采购链透传字段,2026-11-12 新增,隐藏):采购订单行上的库存快照 —— 金蝶 inv_qty 在**制单那一刻**的库存数量(行上无仓库 = 全仓合计),不是实时库存;沿 采购订单→送料暂收→来料检验 逐站下传,仅供追溯,不可用于可用量/缺料判断。实时库存见 kucun。
COL	qc_insp_detail	仓位编码	nvarchar(400)	null	来料检验行的仓位编码(界面显示名「仓位」)。随送料暂收单生单带入;参照仓位档案 WHLOC,按本行仓库级联。
COL	qc_insp_detail	仓位名称	nvarchar(800)	null	来料检验行的仓位名称(隐藏辅助列,参照回写用)。
COL	qc_insp_detail	仓位id	nvarchar(2000)	null	来料检验行的仓位id(隐藏辅助列,参照回写/反查用)。
COL	qc_insp_detail	采购单号	nvarchar(400)	null	来料检验行的来源采购订单号(行级)。合单生单后一张暂收单可能跨多张采购订单,靠它与「采购订单行号」一起认出本行原属哪张订单的哪一行。
COL	qc_insp_detail	赠品数量	decimal(9)	null	赠品数量:该行数量里属于赠品的份额(赠品不计价,单价与金额恒为 0)。判定口径 = 有采购订单号 + 采购订单行号 0 + 单价 0,与销售出库同一口径。
COL	qc_insp_detail	不合格率	nvarchar(100)	null	不合格率(2026-12-09 用户口径:明细行自动算 = 不合格数量 ÷ 送检数量,百分比文本如 20%;不是为了退货,只作记录并随链带到采购入库单):保存/审核时由 ButtonService 重算,界面只读
COL	qc_insp_detail	是否全部入库	nvarchar(20)	null	是否全部入库(2026-12-09 用户口径):是 ⇒ 该行 送检数量 全部进采购入库单(合格+不合格),不生成暂收退回单;否/空 ⇒ 合格数量进采购入库、不合格数量走暂收退料(既有口径)。跳检审核会把整单所有行写成「是」

===== QC_RETURN =====
-- yj_field (place, seq)
FIELD	detail	30	物料名称	物料名称	参照	160	E--V		INV	存货名称	存货名称			Material Name		1796
FIELD	detail	40	规格型号	规格型号	文本	140	E--V							Specification		1797
FIELD	detail	60	单位	单位	参照	70	E-H-		UOM	计量单位名称	计量单位名称			UOM		1798
FIELD	detail	70	单价	单价	小数	90	E--V							Unit Price		7547
FIELD	detail	80	退货数量	退货数量	小数	100	ER-V									1799
FIELD	detail	85	送检数量	送检数量	小数	100	---V									11585
FIELD	detail	90	计量单位	计量单位	参照	90	E--V		UOM	计量单位名称	计量单位名称			Unit of measurement		7546
FIELD	detail	100	采购订单行号	采购订单行号	文本	110	E--V									7545
FIELD	detail	101	采购单号	采购单号	文本	140	---V							Src PO No.		14511
FIELD	detail	105	现存量	现存量	小数	100	--H-							Current inventory		14422
FIELD	detail	120	报废数量	报废数量	小数	100	E-H-									7654
FIELD	detail	130	剩余数量	剩余数量	小数	100	E-H-									7655
FIELD	detail	206	批次号	批次号	文本	150	---V									11465
FIELD	header	70	退货类型	退货类型	下拉框	110	E--V						SELECT v FROM (VALUES (N'退供应商'),(N'报废'),(N'让步接收')) AS t(v)			7651
FIELD	header	90	退货原因	退货原因	文本	260	E--V							Reason for return		1789
FIELD	header	100	经手人	经手人	参照	100	E--V		EMP	员工名称	员工名称			Person in charge		1790
FIELD	header	120	审核人	审核人	参照	90	---V		EMP	员工名称	员工名称			Approved by		1793
FIELD	header	130	审核时间	审核时间	文本	140	---V							Approved at		1794
FIELD	header	150	附件1	附件1	附件	220	E--V									9537
FIELD	header	160	附件2	附件2	附件	220	E--V									9538
FIELD	header	170	附件3	附件3	附件	220	E--V									9539
FIELD	header	180	附件4	附件4	附件	220	E--V									9540
FIELD	header	190	附件5	附件5	附件	220	E--V									9541
FIELD	header	200	附件6	附件6	附件	220	E--V									9542
FIELD	header	300	ERP单号	ERP单号	文本	130	---V									13835
FIELD	header	310	是否已转ERP	是否已转ERP	文本	130	---V									13836
FIELD	header	320	转ERP操作人	转ERP操作人	文本	130	---V									13837
FIELD	header	330	转ERP时间	转ERP时间	文本	130	---V									13838
FIELD	header,detail	140	备注	备注	文本	220	E--V							Remark		1791
FIELD	query,detail	20	物料编码	物料编码	参照	120	ER-V		INV	存货编码	存货名称			Material Code		1795
FIELD	query,detail	110	不良原因	不良原因	参照	150	E--V		REJECT	不合格原因	不合格原因					7653
FIELD	query,header	10	单据编号	单据编号	文本	140	-R-V							Document Number		1785
FIELD	query,header	20	单据日期	单据日期	日期	120	ER-V							Document Date		1786
FIELD	query,header	30	检验单号	检验单号	参照	140	E--V		QC_INSP	单据编号	单据编号					1787
FIELD	query,header	40	采购订单号	采购订单号	文本	150	E--V							Purchase Order Number		7544
FIELD	query,header	50	批次号	批次号	文本	160	---V									11464
FIELD	query,header	60	供应商	供应商	参照	180	E--V		GFDA	mc	mc			Vendor		1788
FIELD	query,header	80	仓库	仓库	参照	150	E--V		WH	仓库名称	仓库名称			Warehouse		7652
FIELD	query,header	110	单据状态	单据状态	文本	90	---V							Doc status		1792
-- config.json -> (空;运行时配置由 PanelConfigService 现算)
COL	qc_return	id	int(4)	NOT NULL	
COL	qc_return	单据编号	nvarchar(120)	NOT NULL	单号(面板字段列)
COL	qc_return	单据日期	nvarchar(40)	null	
COL	qc_return	检验单号	nvarchar(120)	null	检验单号(来源来料检验单单号,审核自动生单/选单带入;2026-09-30 补列回补溯源)
COL	qc_return	供应商	nvarchar(400)	null	
COL	qc_return	退货原因	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_return	经手人	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_return	备注	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_return	单据状态	nvarchar(20)	NOT NULL	
COL	qc_return	审核人	nvarchar(100)	null	审核人(流程)(面板字段列)
COL	qc_return	审核时间	nvarchar(60)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_return	审批人	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_return	审批时间	nvarchar(60)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_return	asp_user1	nvarchar(100)	null	
COL	qc_return	asp_time1	datetime2(8)	null	
COL	qc_return	asp_user2	nvarchar(100)	null	
COL	qc_return	asp_time2	datetime2(8)	null	
COL	qc_return	asp_cancel	char(1)	null	
COL	qc_return	采购订单号	nvarchar(1000)	null	来源采购订单号(链路带入:采购订单→送料暂收→来料检验→暂收退回)
COL	qc_return	附件1	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_return	附件2	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_return	附件3	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_return	附件4	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_return	附件5	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_return	附件6	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	qc_return	批次号	nvarchar(100)	null	送料批次号:**纯日期 yyyyMMdd**(如 20261019;2026-10-19 口径,不再拼供应商编码),随链继承;历史号原样保留
COL	qc_return	退货类型	nvarchar(100)	null	退货类型(退供应商/报废/让步接收;与来料检验单行「处置方式」闭环)
COL	qc_return	仓库	nvarchar(200)	null	仓库(退回出库仓,参照仓库档案 WH,存仓库名称)
COL	qc_return	备用1	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用2	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用3	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用4	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用5	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用6	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用7	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用8	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用9	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用10	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用11	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用12	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用13	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用14	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用15	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用16	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用17	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用18	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用19	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	备用20	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return	是否已转ERP	nvarchar(40)	null	是否已转ERP:否/是。暂收退料单审核后点「转ERP」推金蝶采购退货单(pur_ret)成功置「是」;弃审自动清回「否」(2026-10-19 接入)
COL	qc_return	ERP单号	nvarchar(200)	null	ERP单号:转ERP 成功后回写的**金蝶采购退货单单号**(金蝶自动编号,如 CJTH-…);弃审清空(2026-10-19 接入)
COL	qc_return	转ERP操作人	nvarchar(200)	null	转ERP操作人:执行「转ERP」的账号;弃审清空(2026-10-19 接入)
COL	qc_return	转ERP时间	nvarchar(120)	null	转ERP时间:转ERP 成功的时刻(yyyy-MM-dd HH:mm:ss 文本,与其余 7 张已接转ERP的单据同格式);弃审清空(2026-10-19 接入)
COL	qc_return_detail	id	int(4)	NOT NULL	
COL	qc_return_detail	单据编号	nvarchar(120)	NOT NULL	单号(面板字段列)
COL	qc_return_detail	物料编码	nvarchar(200)	null	
COL	qc_return_detail	物料名称	nvarchar(400)	null	
COL	qc_return_detail	规格型号	nvarchar(400)	null	
COL	qc_return_detail	单位	nvarchar(100)	null	单位:暂收退料单明细的计量单位(参照计量单位档案 UOM;面板 QC_RETURN 明细隐藏列,与「计量单位」同源)
COL	qc_return_detail	退货数量	decimal(9)	null	退货数量:本行退给供应商的数量(暂收退料单明细「退货数量」的落库列;与不良原因/报废数量分开记账)
COL	qc_return_detail	批号	nvarchar(60)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	qc_return_detail	备注	nvarchar(400)	null	
COL	qc_return_detail	asp_user1	nvarchar(100)	null	
COL	qc_return_detail	asp_time1	datetime2(8)	null	
COL	qc_return_detail	asp_user2	nvarchar(100)	null	
COL	qc_return_detail	asp_time2	datetime2(8)	null	
COL	qc_return_detail	asp_cancel	char(1)	null	
COL	qc_return_detail	采购订单行号	nvarchar(1000)	null	对应采购订单行号(链路带入)
COL	qc_return_detail	计量单位	nvarchar(100)	null	计量单位(自检验行带入)
COL	qc_return_detail	单价	decimal(9)	null	单价(自检验行带入)
COL	qc_return_detail	批次号	nvarchar(100)	null	送料批次号(采购订单分批送料:批次号=采购订单号+3位序号;由生单自动生成,贯通暂收/检验/入库/退回)
COL	qc_return_detail	不良原因	nvarchar(200)	null	不良原因(行级原因归类,参照不合格原因档案 REJECT;头「退货原因」为整单说明)
COL	qc_return_detail	报废数量	decimal(9)	null	报废数量(不合格中就地报废的量;与「退货数量」=退供应商分开记账)
COL	qc_return_detail	剩余数量	decimal(9)	null	剩余数量(本行退货后仍余的量;参照库入库行同名存储式字段)
COL	qc_return_detail	备用1	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用2	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用3	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用4	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用5	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用6	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用7	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用8	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用9	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用10	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用11	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用12	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用13	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用14	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用15	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用16	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用17	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用18	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用19	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	备用20	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	qc_return_detail	送检数量	decimal(9)	null	送检数量:来料检验单明细的送检数量(检验单审核自动生成本退料单时随链带入,只读);特采按钮按它填特采单「总数量」
COL	qc_return_detail	特采	bit(1)	NOT NULL	特采(已停用 2026-11-28 起):原「退料行勾特采 → 生成特采单」的发起开关。特采改由「检验数据记录判不合格 → 不合格品处理单(来料)」发起,yj_field 已删除,本列仅留档历史数据,新代码不得再读写
COL	qc_return_detail	现存量	decimal(9)	null	现存量(采购链透传字段,2026-11-12 新增,隐藏):采购订单行上的库存快照 —— 金蝶 inv_qty 在**制单那一刻**的库存数量(行上无仓库 = 全仓合计),不是实时库存;沿 采购订单→送料暂收→来料检验→暂收退回 逐站下传(退料行由检验行镜像),仅供追溯。实时库存见 kucun。
COL	qc_return_detail	采购单号	nvarchar(400)	null	暂收退回行的来源采购订单号(行级),口径同来料检验行。

===== PURCHASE_IN =====
-- yj_field (place, seq)
FIELD	detail	20	存货名称	存货名称	参照	140	ER-V		INV	存货名称	存货名称			Inventory Name		15589
FIELD	detail	30	规格型号	规格型号	文本	140	E--V							Specification		15590
FIELD	detail	40	实收数量	实收数量	小数	110	ER-V							Actual received quantity		15593
FIELD	detail	50	计量单位	计量单位	下拉框	140	ER-V						SELECT v FROM (VALUES (N'件'),(N'kg'),(N'套'),(N'升')) AS t(v)	Unit of measurement		15595
FIELD	detail	50	赠品数量	赠品数量	小数	100	E--V							Gift Qty		15596
FIELD	detail	60	实收数量2	实收数量2	小数	110	E--V							Paid-in quantity 2		15598
FIELD	detail	70	计量单位2	计量单位2	下拉框	140	E--V						SELECT v FROM (VALUES (N'件'),(N'kg'),(N'套'),(N'升')) AS t(v)	Unit of measurement 2		15599
FIELD	detail	80	单价	单价	小数	110	E--V							Unit Price		15602
FIELD	detail	90	金额	金额	小数	110	E--V							Amount		15603
FIELD	detail	100	税率%	税率%	小数	110	E--V						SELECT v FROM (VALUES (N'0'),(N'3'),(N'6'),(N'9'),(N'13')) AS t(v)	Tax rate%		15605
FIELD	detail	110	含税单价	含税单价	小数	110	E--V							Unit price including tax		15607
FIELD	detail	120	含税金额	含税金额	小数	110	E--V							Incl. tax amt		15609
FIELD	detail	130	批号	批号	文本	120	E-H-							Lot No.		15611
FIELD	detail	140	是否来料检验	是否来料检验	下拉框	90	---V						SELECT v FROM (VALUES (N'是'),(N'否')) AS t(v)			15613
FIELD	detail	150	特采	特采	下拉框	90	---V						SELECT v FROM (VALUES (N'是'),(N'否')) AS t(v)			15615
FIELD	detail	155	不合格率	不合格率	文本	90	---V							Defect Rate		16114
FIELD	detail	160	行号	行号	文本	120	E-H-							Line No.		15617
FIELD	detail	170	现存量	现存量	小数	110	E--V							Current inventory		15619
FIELD	detail	180	商品id	商品id	文本	120	E-H-									15621
FIELD	detail	190	仓库	仓库	参照	140	ER-V		WH	仓库名称	仓库名称					15622
FIELD	detail	195	仓位	仓位编码	参照	120	E--V		WHLOC	仓位编码	仓位编码	仓库=$仓库		Bin		15623
FIELD	detail	200	商品是否多单位	商品是否多单位	文本	120	E-H-									15625
FIELD	detail	210	商品是否序列号	商品是否序列号	文本	120	E-H-									15626
FIELD	detail	220	商品是否辅助属性	商品是否辅助属性	文本	120	E-H-									15629
FIELD	detail	230	商品是否保质期	商品是否保质期	文本	120	E-H-									15631
FIELD	detail	240	商品是否批次	商品是否批次	文本	120	E-H-									15633
FIELD	detail	250	仓库id	仓库id	文本	120	E-H-									15635
FIELD	detail	260	仓库启用仓位管理	仓库启用仓位管理	文本	120	E-H-									15637
FIELD	detail	270	仓位id	仓位id	文本	120	E-H-									15639
FIELD	detail	290	采购订单行号	源单行号	文本	110	E--V									15641
FIELD	detail	300	辅助属性id	辅助属性id	文本	120	E-H-									15643
FIELD	detail	310	批次号	批次号	文本	150	---V									15646
FIELD	detail	320	辅助属性名称	辅助属性名称	文本	120	E-H-									15647
FIELD	detail	330	辅助属性编码	辅助属性编码	文本	120	E-H-									15649
FIELD	detail	340	辅助属性1id	辅助属性1id	文本	120	E-H-									15652
FIELD	detail	350	辅助属性1名称	辅助属性1名称	文本	120	E-H-									15654
FIELD	detail	360	辅助属性1编码	辅助属性1编码	文本	120	E-H-									15656
FIELD	detail	370	辅助属性2id	辅助属性2id	文本	120	E-H-									15658
FIELD	detail	380	辅助属性2名称	辅助属性2名称	文本	120	E-H-									15660
FIELD	detail	390	辅助属性2编码	辅助属性2编码	文本	120	E-H-									15662
FIELD	detail	400	辅助属性3id	辅助属性3id	文本	120	E-H-									15664
FIELD	detail	410	辅助属性3名称	辅助属性3名称	文本	120	E-H-									15666
FIELD	detail	420	辅助属性3编码	辅助属性3编码	文本	120	E-H-									15668
FIELD	detail	430	条形码	条形码	文本	120	E-H-									15670
FIELD	detail	440	产地	产地	文本	120	E-H-									15672
FIELD	detail	450	注册证号	注册证号	文本	120	E-H-									15674
FIELD	detail	460	生产许可证	生产许可证	文本	120	E-H-									15676
FIELD	detail	470	保质期到期日	保质期到期日	日期	120	E-H-									15678
FIELD	detail	480	有效期至	有效期至	文本	120	E-H-									15680
FIELD	detail	490	保质期类型	保质期类型	文本	120	E-H-									15682
FIELD	detail	500	保质期	保质期	文本	120	E-H-									15684
FIELD	detail	510	序列号清单	序列号清单	文本	120	E-H-									15686
FIELD	detail	520	序列号流转ID	序列号流转ID	文本	120	E-H-									15688
FIELD	detail	530	基本单位id	基本单位id	文本	120	E-H-									15690
FIELD	detail	540	基本单位名称	基本单位名称	文本	120	E-H-									15692
FIELD	detail	550	基本单位编码	基本单位编码	文本	120	E-H-									15694
FIELD	detail	560	单位id	单位id	文本	120	E-H-									15696
FIELD	detail	570	单位编码	单位编码	文本	120	E-H-									15698
FIELD	detail	580	辅助单位id	辅助单位id	文本	120	E-H-									15700
FIELD	detail	590	辅助单位编码	辅助单位编码	文本	120	E-H-									15702
FIELD	detail	600	换算率2	换算率2	文本	120	E-H-									15704
FIELD	detail	610	基本数量	基本数量	文本	120	E-H-									15706
FIELD	detail	620	库存基本数量	库存基本数量	文本	120	E-H-									15708
FIELD	detail	630	默认浮动数量	默认浮动数量	文本	120	E-H-									15710
FIELD	detail	640	辅助换算系数	辅助换算系数	文本	120	E-H-									15712
FIELD	detail	650	换算系数	换算系数	文本	120	E-H-									15714
FIELD	detail	660	折扣额	折扣额	文本	120	E-H-									15716
FIELD	detail	670	源单编号	源单编号	文本	120	---V									15718
FIELD	detail	680	源单类型id	源单类型id	文本	120	E-H-									15720
FIELD	detail	690	源单类型名称	源单类型名称	文本	120	E-H-									15721
FIELD	detail	700	源单类型编码	源单类型编码	文本	120	E-H-									15723
FIELD	detail	710	源单内部id	源单内部id	文本	120	E-H-									15725
FIELD	detail	720	源单日期	源单日期	日期	120	E-H-									15727
FIELD	detail	730	源单分录id	源单分录id	文本	120	E-H-									15729
FIELD	detail	740	分录结算状态	分录结算状态	文本	120	E-H-									15730
FIELD	detail	750	折扣率%	折扣率%	文本	120	E-H-									15732
FIELD	detail	760	成本视图	成本视图	文本	120	E-H-									15733
FIELD	detail	770	单位成本视图	单位成本视图	文本	120	E-H-									15735
FIELD	detail	780	退货数量	退货数量	文本	120	E-H-									15737
FIELD	detail	790	价税合计本位币	价税合计本位币	文本	120	E-H-									15738
FIELD	detail	800	是否赠品	是否赠品	文本	120	E-H-									15740
FIELD	detail	810	送检数量	送检数量	小数	100	--H-									15741
FIELD	detail	820	部门名称	部门名称	文本	120	--H-							Department Name		15743
FIELD	detail	830	生产日期	生产日期	日期	110	--H-									15744
FIELD	detail	840	仓库名称_sp_name	仓库名称_sp_name	文本	120	E-H-									15746
FIELD	detail	850	换算率_conversion_rate	换算率_conversion_rate	文本	120	E-H-									15747
FIELD	detail	860	本次结算金额本位币	本次结算金额本位币	文本	120	E-H-									15748
FIELD	detail	870	备注	备注	文本	200	---V									15749
FIELD	header	40	汇率	汇率	小数	110	E--V							Exchange rate		15592
FIELD	header	90	附件1	附件1	附件	220	E--V									15604
FIELD	header	100	附件2	附件2	附件	220	E--V									15606
FIELD	header	110	附件3	附件3	附件	220	E--V									15608
FIELD	header	120	附件4	附件4	附件	220	E--V									15610
FIELD	header	130	附件5	附件5	附件	220	E--V									15612
FIELD	header	140	附件6	附件6	附件	220	E--V									15614
FIELD	header	160	采购订单号	采购订单号	文本	140	E--V							Purchase Order Number		15618
FIELD	header	180	创建时间	创建时间	日期	130	E--V							Created at		15620
FIELD	header	200	单据关闭状态	单据关闭状态	文本	130	E-H-									15624
FIELD	header	220	经手人编码	经手人编码	文本	130	E-H-							Handler code		15628
FIELD	header	230	交货方式	交货方式	文本	130	E--V									15630
FIELD	header	240	交货方式编码	交货方式编码	文本	130	E-H-									15632
FIELD	header	250	结算状态	结算状态	文本	130	E--V									15634
FIELD	header	260	修改时间	修改时间	日期	130	E-H-									15636
FIELD	header	270	创建人	创建人	文本	130	E-H-									15638
FIELD	header	280	修改人	修改人	文本	130	E-H-									15640
FIELD	header	300	ERP单号	ERP单号	文本	120	---V									15644
FIELD	header	310	转ERP操作人	转ERP操作人	文本	100	---V									15645
FIELD	header	320	转ERP时间	转ERP时间	日期	130	---V									15648
FIELD	header	330	是否已转ERP	是否已转ERP	文本	80	--H-									15650
FIELD	header	340	部门	部门	参照	130	E-H-		DEPT	部门名称	部门名称			Department		15651
FIELD	header	350	部门编码	部门编码	参照	130	E-H-		DEPT	部门编码	部门名称			Department Code		15653
FIELD	header	360	客户	客户	文本	130	E-H-							Customer		15655
FIELD	header	370	客户编码	客户编码	文本	130	E-H-							Customer Code		15657
FIELD	header	380	联系人电话	联系人电话	文本	130	E--V									15659
FIELD	header	390	联系人国家名称	联系人国家名称	文本	130	E-H-									15661
FIELD	header	400	联系人国家编码	联系人国家编码	文本	130	E-H-									15663
FIELD	header	410	联系人省份名称	联系人省份名称	文本	130	E-H-									15665
FIELD	header	420	联系人省份编码	联系人省份编码	文本	130	E-H-									15667
FIELD	header	430	联系人市区名称	联系人市区名称	文本	130	E-H-									15669
FIELD	header	440	联系人市区编码	联系人市区编码	文本	130	E-H-									15671
FIELD	header	450	联系人区县名称	联系人区县名称	文本	130	E-H-									15673
FIELD	header	460	联系人区县编码	联系人区县编码	文本	130	E-H-									15675
FIELD	header	470	联系地址	联系地址	文本	130	E-H-									15677
FIELD	header	480	付款方式	付款方式	文本	130	E-H-							Payment Method		15679
FIELD	header	490	预付金额	预付金额	文本	130	E-H-									15681
FIELD	header	500	付款账户	付款账户	文本	130	E-H-									15683
FIELD	header	510	保险金额	保险金额	文本	130	E-H-									15685
FIELD	header	520	到期日	到期日	日期	130	E--V									15687
FIELD	header	530	结算期限编码	结算期限编码	文本	130	E-H-									15689
FIELD	header	540	结算期限	结算期限	文本	130	E-H-									15691
FIELD	header	550	发货人	发货人	文本	130	E-H-							Shipper		15693
FIELD	header	560	发货电话	发货电话	文本	130	E-H-									15695
FIELD	header	570	发货地址	发货地址	文本	130	E-H-									15697
FIELD	header	580	发货国家名称	发货国家名称	文本	130	E-H-									15699
FIELD	header	590	发货国家编码	发货国家编码	文本	130	E-H-									15701
FIELD	header	600	发货省份名称	发货省份名称	文本	130	E-H-									15703
FIELD	header	610	发货省份编码	发货省份编码	文本	130	E-H-									15705
FIELD	header	620	发货市区名称	发货市区名称	文本	130	E-H-									15707
FIELD	header	630	发货市区编码	发货市区编码	文本	130	E-H-									15709
FIELD	header	640	发货区县名称	发货区县名称	文本	130	E-H-									15711
FIELD	header	650	发货区县编码	发货区县编码	文本	130	E-H-									15713
FIELD	header	660	仓库编码	仓库编码	参照	130	E-H-		WH	仓库编码	仓库名称			Warehouse Code		15715
FIELD	header	670	仓位	仓位	文本	130	E-H-									15717
FIELD	header	680	仓位编码	仓位编码	文本	130	E-H-									15719
FIELD	header	690	批次键	批次键	整数	80	--H-									15722
FIELD	header	700	单据状态_bill_status	单据状态_bill_status	文本	130	E-H-									15724
FIELD	header	710	审核时间_audit_time	审核时间_audit_time	日期	130	E-H-									15726
FIELD	header	730	创建人编码	创建人编码	文本	130	E-H-									15728
FIELD	header	750	修改人编码	修改人编码	文本	130	E-H-									15731
FIELD	header	760	审核人_auditor_name	审核人_auditor_name	文本	130	E-H-									15734
FIELD	header	780	审核人编码	审核人编码	文本	130	E-H-									15736
FIELD	header	800	未结算金额本位币	未结算金额本位币	文本	130	E-H-									15739
FIELD	header	820	付款方式编码	付款方式编码	文本	130	E-H-									15742
FIELD	header	840	付款账户编码	付款账户编码	文本	130	E-H-									15745
FIELD	header	900	来源	来源单据	文本	130	--H-							Source		15750
FIELD	header	910	来源单号	来源单号	文本	150	--H-							Source no.		15751
FIELD	query,detail	10	存货编码	存货编码	参照	120	ER-V		INV	存货编码	存货名称			Inventory Code		15586
FIELD	query,header	10	单据日期	单据日期	日期	140	ER-V							Document Date		15587
FIELD	query,header	20	单据编号	单据编号	文本	140	ER-V							Document Number		15588
FIELD	query,header	30	入库类别	入库类别	下拉框	110	E--V						SELECT v FROM (VALUES (N'采购入库'),(N'其他入库')) AS t(v)	In type		15591
FIELD	query,header	50	供应商编码	供应商编码	参照	140	E--V		GFDA	dm	mc			Vendor code		15594
FIELD	query,header	60	供应商	供应商	参照	140	ER-V		GFDA	mc	mc			Vendor		15597
FIELD	query,header	70	匹配来源单号	匹配来源单号	文本	130	E-H-							Matched source no.		15600
FIELD	query,header	80	经手人	经手人	参照	140	E--V		EMP	员工名称	员工名称			Person in charge		15601
FIELD	query,header	150	验货人	验货人	参照	100	E-H-		EMP	员工名称	员工名称			Inspector		15616
FIELD	query,header	210	销售订单号	销售订单号	文本	130	E-H-							Sales order no.		15627
FIELD	query,header	290	批次号	批次号	文本	160	---V									15642
-- config.json -> (空;运行时配置由 PanelConfigService 现算)
COL	bd_purchase_in	id	int(4)	NOT NULL	
COL	bd_purchase_in	单据日期	date(3)	null	
COL	bd_purchase_in	单据编号	nvarchar(400)	null	单号(面板字段列)
COL	bd_purchase_in	业务类型	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	币种	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	汇率	decimal(9)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	供应商编码	nvarchar(400)	null	
COL	bd_purchase_in	供应商	nvarchar(400)	null	
COL	bd_purchase_in	供应商简称	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	经手人	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	项目	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	外部单据号	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	采购订单号	nvarchar(400)	null	
COL	bd_purchase_in	合同号	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	资金批次	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	采购类型	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	合同号最新	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	备注	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	单据状态	nvarchar(20)	NOT NULL	
COL	bd_purchase_in	审核人	nvarchar(100)	null	审核人(流程)(面板字段列)
COL	bd_purchase_in	审核时间	datetime2(8)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	审批人	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	审批时间	datetime2(8)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	asp_user1	nvarchar(100)	null	
COL	bd_purchase_in	asp_time1	datetime2(8)	null	
COL	bd_purchase_in	asp_user2	nvarchar(100)	null	
COL	bd_purchase_in	asp_time2	datetime2(8)	null	
COL	bd_purchase_in	asp_cancel	char(1)	null	
COL	bd_purchase_in	验货人	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	匹配来源单号	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	来源单据	nvarchar(200)	null	
COL	bd_purchase_in	来源单号	nvarchar(200)	null	
COL	bd_purchase_in	销售订单号	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	入库类别	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	金额	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	创建时间	nvarchar(1000)	null	
COL	bd_purchase_in	单据状态2	nvarchar(1000)	null	
COL	bd_purchase_in	单据关闭状态	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	供应商id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	经手人id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	经手人编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	交货方式id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	交货方式	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	交货方式编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	结算状态	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	修改时间	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	审核时间2	nvarchar(1000)	null	审核时间2:ERP 血统的第二个审核时间列(面板未登记,界面不显示)
COL	bd_purchase_in	创建人id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	创建人id	nvarchar(1000)	null	采购入库单头表连接键(v_stock_movement 第1路)
COL	bd_purchase_in	创建人	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	创建人编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	修改人id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	修改人	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	修改人编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	审核人id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	审核人2	nvarchar(1000)	null	审核人(业务)(面板字段列)
COL	bd_purchase_in	审核人编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	交易类型	nvarchar(1000)	null	
COL	bd_purchase_in	部门id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	部门	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	部门编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	客户id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	客户	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	客户编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人电话	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人国家id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人国家名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人国家编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人省份id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人省份名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人省份编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人市区id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人市区名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人市区编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人区县id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人区县名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系人区县编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	联系地址	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	未结算金额	nvarchar(1000)	null	
COL	bd_purchase_in	未结算金额本位币	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	应收款余额	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	上次欠款	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	付款方式id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	付款方式	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	付款方式编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	预付金额	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	整单折扣额	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	付款账户id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	付款账户	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	付款账户编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	整单折扣率%	nvarchar(1000)	null	
COL	bd_purchase_in	保险金额	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	商品分录	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	币种id	nvarchar(1000)	null	
COL	bd_purchase_in	到期日	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	结算期限id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	结算期限编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	结算期限	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货人	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货电话	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货地址	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货国家id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货国家名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货国家编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货省份id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货省份名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货省份编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货市区id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货市区名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货市区编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货区县id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货区县名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	发货区县编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	采购费用分录	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	付款信息分录	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	附件地址	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	仓库id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	仓库编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	仓位id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	仓位	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	仓位编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	ERP单号	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	转ERP操作人	nvarchar(100)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	转ERP时间	nvarchar(60)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	是否已转ERP	nvarchar(20)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	附件1	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	bd_purchase_in	附件2	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	bd_purchase_in	附件3	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	bd_purchase_in	附件4	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	bd_purchase_in	附件5	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	bd_purchase_in	附件6	nvarchar(1000)	null	单据附件列位(与送料暂收单同款:页面单格聚合,上传按序占位,文件实体存 yj_attachment)
COL	bd_purchase_in	批次号	nvarchar(100)	null	送料批次号:**纯日期 yyyyMMdd**(如 20261019;2026-10-19 口径,不再拼供应商编码),随链继承;历史号原样保留
COL	bd_purchase_in	批次键	int(4)	null	批次键:批次台账 yj_doc_batch.id;采购入库单审核时凭它取号并回填全链批次号
COL	bd_purchase_in	单据状态_bill_status	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	supplier_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	emp_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	delivery_type_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	审核时间_audit_time	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	creator_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	creator_number	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	modifier_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	modifier_number	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	auditor_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	审核人_auditor_name	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	auditor_number	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	dept_id	nvarchar(1000)	null	所属部门(关联 yj_dept.id)
COL	bd_purchase_in	customer_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	contact_country_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	contact_province_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	contact_city_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	contact_district_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	total_unsettle_amount_for	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	edit_pay_type_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	edit_pay_type_number	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	edit_pay_account_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	edit_pay_account_number	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	setting_term_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	dispatcher_country_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	dispatcher_province_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	dispatcher_city_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	dispatcher_district_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	bill_stock_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	bill_sp_id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bd_purchase_in	备用1	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用2	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用3	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用4	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用5	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用6	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用7	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用8	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用9	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用10	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用11	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用12	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用13	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用14	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用15	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用16	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用17	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用18	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用19	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bd_purchase_in	备用20	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	id	int(4)	NOT NULL	
COL	bl_purchase_in	单据编号	nvarchar(200)	null	单号(面板字段列)
COL	bl_purchase_in	存货名称	nvarchar(200)	null	
COL	bl_purchase_in	存货图片	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	规格型号	nvarchar(400)	null	
COL	bl_purchase_in	实收数量	decimal(9)	null	
COL	bl_purchase_in	计量单位	nvarchar(200)	null	
COL	bl_purchase_in	实收数量2	decimal(9)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	计量单位2	nvarchar(200)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	计量单位组合	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	换算率	decimal(9)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	单价	decimal(9)	null	
COL	bl_purchase_in	税率%	decimal(9)	null	
COL	bl_purchase_in	单价2	decimal(9)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	含税单价2	decimal(9)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	含税单价	decimal(9)	null	
COL	bl_purchase_in	金额	decimal(9)	null	
COL	bl_purchase_in	含税金额	decimal(9)	null	
COL	bl_purchase_in	费用调整	decimal(9)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	费用金额	decimal(9)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	现存量	decimal(9)	null	
COL	bl_purchase_in	现存量说明	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	产成品图片	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	备注	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	asp_user1	nvarchar(100)	null	
COL	bl_purchase_in	asp_time1	datetime2(8)	null	
COL	bl_purchase_in	asp_cancel	char(1)	null	
COL	bl_purchase_in	asp_user2	nvarchar(100)	null	
COL	bl_purchase_in	asp_time2	datetime2(8)	null	
COL	bl_purchase_in	批号	nvarchar(60)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	存货编码	nvarchar(200)	null	
COL	bl_purchase_in	行号	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	商品id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	商品是否多单位	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	商品是否序列号	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	商品是否辅助属性	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	商品是否保质期	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	商品是否批次	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	仓库id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	仓库编码	nvarchar(1000)	null	
COL	bl_purchase_in	仓库启用仓位管理	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	仓位id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	仓库名称_sp_name	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	仓位编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性1id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性1名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性1编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性2id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性2名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性2编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性3id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性3名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助属性3编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	条形码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	产地	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	注册证号	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	生产许可证	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	保质期到期日	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	有效期至	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	保质期类型	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	保质期	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	序列号清单	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	序列号流转ID	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	基本单位id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	基本单位名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	基本单位编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	单位id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	单位编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助单位id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助单位编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	换算率2	nvarchar(1000)	null	换算率2:采购入库单明细辅助单位换算率(面板 PURCHASE_IN 明细隐藏列,随 ERP 血统保留)
COL	bl_purchase_in	基本数量	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	库存基本数量	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	默认浮动数量	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	辅助换算系数	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	换算系数	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	折扣额	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	源单编号	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	源单类型id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	源单类型名称	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	源单类型编码	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	源单内部id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	源单日期	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	源单行号	nvarchar(1000)	null	采购订单行号(链路带入;金蝶同步时落 src_seq;转ERP 推送为 src_seq)
COL	bl_purchase_in	源单分录id	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	分录结算状态	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	本次结算金额本位币	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	折扣率%	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	成本视图	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	单位成本视图	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	退货数量	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	价税合计本位币	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	是否赠品	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	仓位名称	nvarchar(400)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	是否来料检验	nvarchar(20)	null	是否来料检验(本地MES维护;金蝶按商品档案检验方式自行触发,不推接口)
COL	bl_purchase_in	批次号	nvarchar(100)	null	送料批次号(采购订单分批送料:批次号=采购订单号+3位序号;由生单自动生成,贯通暂收/检验/入库/退回)
COL	bl_purchase_in	送检数量	decimal(9)	null	送检数量(来源来料检验单,2026-09-21 补齐)
COL	bl_purchase_in	部门名称	nvarchar(400)	null	部门名称(来源来料检验单,2026-09-21 补齐)
COL	bl_purchase_in	生产日期	nvarchar(40)	null	生产日期(来源来料检验单,2026-09-21 补齐)
COL	bl_purchase_in	特采	nvarchar(20)	null	特采:是=本行由「不合格品处理单(来料)」(QC_TC_IN,2026-11-28 前叫特采单)审批通过后生成,即让步接收的不合格数量入库;否=普通来料检验合格入库或免检直达。生单时写入,只读
COL	bl_purchase_in	换算率_conversion_rate	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	cur_settle_amount_for	nvarchar(1000)	null	历史遗留英文列:无面板字段引用、本表该列全空(2026-09-28 体检)——见《数据库规范》阶段 3 清理候选
COL	bl_purchase_in	仓库	nvarchar(2000)	null	
COL	bl_purchase_in	备用1	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用2	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用3	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用4	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用5	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用6	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用7	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用8	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用9	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用10	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用11	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用12	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用13	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用14	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用15	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用16	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用17	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用18	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用19	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	备用20	nvarchar(1000)	null	预留扩展字段(未绑定)
COL	bl_purchase_in	源行id	int(4)	null	多仓库入库的拆分组锚点:组内所有行(含原行)都记原始行 id,原行 id=源行id 的那行是父行;空=没拆过(2026-11-17)
COL	bl_purchase_in	赠品数量	decimal(9)	null	赠品数量:该行数量里属于赠品的份额(赠品不计价,单价与金额恒为 0)。判定口径 = 有采购订单号 + 采购订单行号 0 + 单价 0,与销售出库同一口径。
COL	bl_purchase_in	不合格率	nvarchar(100)	null	不合格率(2026-12-09 用户口径:由来料检验单明细随链带入,仓库看这批货的不良比例;不参与退货判定):来料检验审核/生单时写,免检直达行为空
