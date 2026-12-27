src=open('cut3.py').read(); exec(src[:src.index("# logo, curtain")].replace("I={n:","I0={n:"))
P=lambda f:cv2.imread(U+f+'.png')
sit,sea,fxs,hid=P('together-sitting'),P('seaside-dusk'),P('effects'),P('who-hides-here')
X=[(6,441),(449,884),(893,1327),(1335,1769)]; Y=[(6,440),(448,880)]
sc=46/434
def sat(i,j,w):                                  # a pair keeps its place in the cell
    a,k=cell(sit,X[i][0],Y[j][0],X[i][1],Y[j][1],holes=500); v,kk=shrink(L(a),k,round(a.shape[1]*sc),round(a.shape[0]*sc),.1,.98); return v,kk
save('kouzy-sit',[sat(0,0,0),sat(1,0,0)]); save('cutiedot-sit',[sat(2,0,0),sat(3,0,0)])
fr=[]
for i in range(4): x,k=cell(sit,X[i][0],Y[1][0],X[i][1],Y[1][1],holes=500); v,kk=shrink(L(x),k,58,58,.1,.98); fr.append((v[5:52,5:55],kk[5:52,5:55]))
save('together',fr)
# who hides here: the thin lines get stronger
def shape(i,j):
    x0,x1=[(14,440),(450,882),(892,1324),(1334,1761)][i]; y0,y1=[(13,437),(447,874)][j]; a=hid[y0:y1,x0:x1].astype(np.float32); bg=np.median(a[4:14].reshape(-1,3),0)
    d=np.abs(a-bg).max(2); lum=light(a); line=np.clip((lum-.13)/.32,0,1); m=(d>9).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((4,4),np.uint8)); n,l,st,_=cv2.connectedComponentsWithStats(m,connectivity=8); k=np.zeros(m.shape,np.float32)
    for q in range(1,n):
        if st[q,4]>120: k[l==q]=1
    w,h=44,43; kk=cv2.resize(k,(w,h),interpolation=cv2.INTER_AREA); v=cv2.resize(line,(w,h),interpolation=cv2.INTER_AREA); return np.clip(.07+v*1.5,0,1),np.where(kk>.35,1.,0.)
save('hider',[shape(i,j) for j in(0,1) for i in range(4)])
# effects, 20 x 20
gx=[(14,258),(267,511),(520,765),(774,1019),(1028,1273),(1282,1525)]; gy=[(15,256),(265,497),(505,732),(741,985)]
fr=[]
for y0,y1 in gy:
    for x0,x1 in gx:
        a=fxs[y0:y1,x0:x1].astype(np.float32); s=max(a.shape[:2]); b=np.tile(np.array([22,4,20],np.float32),(s,s,1)); oy=(s-a.shape[0])//2; b[oy:oy+a.shape[0],:a.shape[1]]=a
        m=(np.abs(b-np.median(a[3:8].reshape(-1,3),0)).max(2)>28).astype(np.float32); kk=cv2.resize(m,(20,20),interpolation=cv2.INTER_AREA); v=cv2.resize(light(b)*m,(20,20),interpolation=cv2.INTER_AREA)/np.maximum(kk,1e-3); fr.append((np.clip(v*1.15,0,1),np.clip(kk*1.4,0,1)*(kk>.18)))
save('effects',fr)
# the sea at dusk
def band(y0,y1,name,lo,hi,h,x0=11,x1=1763,key=True,gam=1.):
    a=sea[y0:y1,x0:x1].astype(np.float32); k=np.ones(a.shape[:2],np.float32)
    if key:
        bg=np.median(sea[210:220,20:200].reshape(-1,3),0); m=(np.abs(a-bg).max(2)<16).astype(np.uint8); n,l,st,_=cv2.connectedComponentsWithStats(m,connectivity=4); top=set(np.unique(l[0]))-{0}; k[np.isin(l,list(top))]=0
    save(name,[shrink(light(a),k,336,h,lo,hi,gam,.3)])
band(12,193,'dusk-sky',.13,.95,36,key=False,gam=1.2); band(204,360,'dusk-clouds',.25,1.,28); band(382,542,'dusk-peaks',.12,.68,29); band(588,691,'sea',.2,.95,20,key=False,gam=1.2); band(700,877,'hill',.12,.95,33)
rows=[];cur=None
for n in('kouzy-sit','cutiedot-sit','together','hider','effects','dusk-sky','dusk-clouds','dusk-peaks','sea','hill'):
    a=cv2.imread(A+n+'.png',-1).astype(float); z=a[...,0]*a[...,3]/255+70*(1-a[...,3]/255); z=np.pad(z,((1,2),(1,3)))[:,:500]
    if cur is not None and cur.shape[1]+z.shape[1]<=500: h=max(cur.shape[0],z.shape[0]); cur=np.concatenate([np.pad(t,((0,h-t.shape[0]),(0,0))) for t in(cur,z)],1)
    else:
        if cur is not None: rows.append(cur)
        cur=z
rows.append(cur); cv2.imwrite('preview.png',cv2.resize(np.concatenate([np.pad(r,((0,0),(0,504-r.shape[1]))) for r in rows]).clip(0,255).astype(np.uint8),None,fx=3,fy=3,interpolation=0))
