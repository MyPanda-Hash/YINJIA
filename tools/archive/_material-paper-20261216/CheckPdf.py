from pathlib import Path
import pymupdf as pdf
for f in sorted(Path(__file__).parent.glob('*.pdf')):
 doc=pdf.open(f)
 print(f.name,len(doc),[round(x*25.4/72,1) for x in doc[0].rect[2:]], [len(page.get_image_info()) for page in doc])
 w,h=map(int,f.stem.split('-')[-1].split('x'))
 assert len(doc)==3
 for i,page in enumerate(doc,1):
  assert abs(page.rect.width*25.4/72-w)<0.6 and abs(page.rect.height*25.4/72-h)<0.6
  assert len(page.get_image_info())==1
  assert ('00'+str(i)) in page.get_text()
  qr=pdf.Rect(page.get_image_info()[0]['bbox'])
  assert page.rect.contains(qr)
  if not f.stem.startswith('semi'):
   page.get_pixmap(clip=qr,matrix=pdf.Matrix(4,4)).save(f.parent/f'{f.stem}-{i}.png')
  assert all(not qr.intersects(pdf.Rect(t[:4])) for t in page.get_text('words'))
