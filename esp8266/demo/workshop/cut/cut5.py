import cv2,numpy as np,json
U=__import__('os').environ.get('SHEETS','../sheets').rstrip('/')+'/';A='../../overture/art/'
S=[('letters-1',[0,222,444,666,888,1110,1332,1553,1774],[0,222,443,665,886],44,155,['01234567','89+-=/:;','()[]&%#@',"'\"_~♥✦♪…"]),
   ('letters-2',[0,277,553,829,1105,1381,1658],[0,238,474,710,946],44,178,['ABCDFG','HIJKMN','OPQRTU','VWXY!?']),
   ('letters-3',[0,315,628,941,1254],[0,315,627,939,1251],57,230,['ELSZ','<>*\\','$^`|','{} 🐾'])]
CW,CH=22,18; G={}
def put(name,m,sc,top):                       # m: cover at sheet size, top: where capitals begin
    xs=np.where(m.max(0)>.5)[0]; x0,x1=xs[0],xs[-1]+1; w=max(2,int(round((x1-x0)*sc))); h=16
    src=np.zeros((int(np.ceil(h/sc)),x1-x0),np.float32); a=int(top-1/sc); part=m[max(a,0):a+src.shape[0],x0:x1]; src[max(-a,0):max(-a,0)+part.shape[0]]=part
    v=np.clip(cv2.resize(src,(w,h),interpolation=cv2.INTER_AREA)*1.35-.1,0,1); V=np.zeros((CH,CW)); V[1:17,1:1+min(w,CW-2)]=v[:,:CW-2]
    rim=np.clip(cv2.dilate(V,np.ones((3,3))),0,1); k=np.where(rim>.12,np.maximum(rim,V),0); G[name]=(V/np.maximum(k,1e-3)*(k>0),k,min(w,CW-2)+1)
for f,X,Y,top,cap,rows in S:
    im=cv2.imread(U+f+'.png').astype(np.float32).mean(2); m=np.clip((im-60)/120,0,1); sc=13/cap
    for j,r in enumerate(rows):
        for i,c in enumerate(r):
            if c==' ': continue
            q=m[Y[j]+9:Y[j+1]-6,X[i]+9:X[i+1]-6]; q=np.where((im[Y[j]+9:Y[j+1]-6,X[i]+9:X[i+1]-6]>150),q,0*q) if q.max()<.5 else q; put(c,q,sc,top-9)
            if c=='…': d=q.copy(); xs=np.where(q.max(0)>.5)[0]; g=xs[0]+int((xs[-1]-xs[0])*.3); d[:,g:]=0; put('.',d,sc,top-9)
            if c=="'": d=np.roll(q,int(105),0); put(',',d,sc,top-9)
order=' '+''.join(sorted(G)); fr=[(np.zeros((CH,CW)),np.zeros((CH,CW)),6)]+[G[c] for c in sorted(G)]
v=np.concatenate([x[0] for x in fr],1); k=np.concatenate([x[1] for x in fr],1); g=np.round(np.clip(v,0,1)*255).astype(np.uint8); cv2.imwrite(A+'letters.png',cv2.merge([g,g,g,np.round(np.clip(k,0,1)*255).astype(np.uint8)]))
json.dump({'letters':order,'widths':[x[2] for x in fr]},open(A+'../letters.json','w'),ensure_ascii=False); print(len(fr),order)
z=v*k+.28*(1-k); n=len(fr); z=np.pad(z,((0,0),(0,(-n%18)*CW))); cv2.imwrite('preview.png',cv2.resize((np.concatenate([z[:,i*18*CW:(i+1)*18*CW] for i in range(z.shape[1]//(18*CW))])*255).astype(np.uint8),None,fx=4,fy=4,interpolation=0))
