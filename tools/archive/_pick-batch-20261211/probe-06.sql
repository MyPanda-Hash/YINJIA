SELECT name, has_filter, filter_definition FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.wo_pick_doc') AND name='UX_wo_pick_doc_wo';
SELECT COUNT(*) AS round_rows FROM dbo.wo_pick_round;
SELECT COUNT(*) AS cols FROM sys.columns WHERE object_id=OBJECT_ID('dbo.wo_pick_doc');
SELECT COUNT(*) AS round_desc FROM sys.extended_properties WHERE major_id=OBJECT_ID('dbo.wo_pick_round') AND name='MS_Description';
