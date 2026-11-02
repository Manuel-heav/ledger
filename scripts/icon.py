from PIL import Image,ImageDraw
for bg,name in [('#143D32','icon'),(None,'mark')]:
 im=Image.new('RGBA',(2048,2048),bg or (0,0,0,0))
 d=ImageDraw.Draw(im)
 for i,fill in enumerate(['#fbfff3','#b7f180','#8bd698']):
  x=530+i*310
  y=496+i*184
  d.rounded_rectangle([x,y,x+243,1552],radius=87,fill=fill)
 im.resize((1024,1024),Image.Resampling.LANCZOS).save('assets/'+name+'.png')
