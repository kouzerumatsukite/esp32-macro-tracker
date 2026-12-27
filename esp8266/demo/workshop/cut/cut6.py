src=open('cut4.py').read(); exec(src[:src.index("sc=46/434")])
def sheet(f,out,hi):
    im=P(f); fr=[]
    for j in range(2):
        for i in range(4): a,k=cell(im,X[i][0],Y[j][0],X[i][1],Y[j][1],holes=700); fr.append(fit((a,k),48/440,48,44,hi,4))
    save(out,fr)
def fit(c,scale,w,h,hi,foot):
    a,k=c; sh,sw=round(a.shape[0]*scale),round(a.shape[1]*scale); v,kk=shrink(L(a),k,sw,sh,.1,hi); V=np.zeros((h,w));K=np.zeros((h,w)); x0=(w-sw)//2; y0=h-sh+foot
    for y in range(h):
        if 0<=y-y0<sh: n=min(w-x0,sw); V[y,x0:x0+n]=v[y-y0,:n]; K[y,x0:x0+n]=kk[y-y0,:n]
    return V,K
sheet('kouzy-trot','kouzy-trot',1.04); sheet('kouzy-run-happy','kouzy-run',1.04); sheet('kouzy-run-scared','kouzy-flee',1.04); sheet('cutiedot-run-scared','cutiedot-run',.93); sheet('cutiedot-trot','cutiedot-trot',.93)
# the sky: 24 things, 30 x 30
im=P('sun-moon-sky'); gx=[(12,260),(266,513),(519,766),(773,1019),(1026,1272),(1279,1525)]; gy=[(14,259),(266,509),(516,745),(752,1001)]; fr=[]
for y0,y1 in gy:
    for x0,x1 in gx:
        a,k=cell(im,x0,y0,x1,y1,holes=1e9,tol=20); s=max(a.shape[:2]); b=np.zeros((s,s,3),np.float32); q=np.zeros((s,s),np.float32); oy=(s-a.shape[0])//2; b[oy:oy+a.shape[0],:a.shape[1]]=a; q[oy:oy+a.shape[0],:a.shape[1]]=k; fr.append(shrink(light(b),q,30,30,.05,.9,1.,.4))
v,k=fr[23]; fr[23]=(np.clip(v*1.3,0,1),k*np.clip(v*1.5-.15,0,1))   # an aurora is only light
save('heavens',fr)
# frames for the dialogues
im=P('dialogue-frames'); on=lambda x0,y0,x1,y1:(np.abs(im[y0:y1,x0:x1].astype(int)-[20,4,22]).max(2)>40).astype(np.float32)
bars=[]
for y0,y1 in((34,193),(219,377),(403,560)):
    m=on(33,y0,1306,y1); r=cv2.resize(m,(128,16),interpolation=cv2.INTER_AREA); k=(r>.42)*1.; k[0]=(r[0]>.3); k[15]=(r[15]>.3); k[:,0]=r[:,0]>.3; k[:,127]=r[:,127]>.3; k[0,3:125]=k[15,3:125]=1; k[3:13,0]=k[3:13,127]=1; bars.append((k,np.ones_like(k)))
save('frame-text',bars)
sq=[]
for x0,y0,x1,y1 in((154,587,422,853),(523,587,804,853),(898,587,1172,853),(1373,604,1687,827)):
    m=on(x0,y0,x1,y1); a=im[y0:y1,x0:x1].astype(np.float32); kk=cv2.resize(m,(46,43),interpolation=cv2.INTER_AREA); v=cv2.resize(light(a)*m,(46,43),interpolation=cv2.INTER_AREA)/np.maximum(kk,1e-3); sq.append((np.clip(v*1.2,0,1),np.clip(kk*1.5,0,1)*(kk>.15)))
save('frame-face',sq)
rows=[];cur=None
for n in('kouzy-trot','kouzy-run','kouzy-flee','cutiedot-run','cutiedot-trot','heavens','frame-text','frame-face'):
    a=cv2.imread(A+n+'.png',-1).astype(float); z=a[...,0]*a[...,3]/255+70*(1-a[...,3]/255)
    if n=='heavens': z=np.concatenate([z[:,:360],z[:,360:]])
    z=np.pad(z,((1,2),(1,3)))[:,:500]
    if cur is not None and cur.shape[1]+z.shape[1]<=500: h=max(cur.shape[0],z.shape[0]); cur=np.concatenate([np.pad(t,((0,h-t.shape[0]),(0,0))) for t in(cur,z)],1)
    else:
        if cur is not None: rows.append(cur)
        cur=z
rows.append(cur); cv2.imwrite('preview.png',cv2.resize(np.concatenate([np.pad(r,((0,0),(0,504-r.shape[1]))) for r in rows]).clip(0,255).astype(np.uint8),None,fx=3,fy=3,interpolation=0))
