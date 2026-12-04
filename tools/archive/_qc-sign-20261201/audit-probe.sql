SET NOCOUNT ON;
SELECT f.label FROM yj_field f WHERE NOT EXISTS (
  SELECT 1 FROM yj_translation t WHERE t.scope='field' AND t.ref_key=f.label AND t.locale='en')
  AND f.panel_code IN ('QC_BHC','QC_BHZ','QC_JJF','QC_SCY','QC_SCP','QC_BHCP') GROUP BY f.label;
SELECT t.name FROM sys.tables t WHERE NOT EXISTS (SELECT 1 FROM sys.extended_properties ep WHERE ep.major_id=t.object_id AND ep.minor_id=0 AND ep.name='MS_Description');
