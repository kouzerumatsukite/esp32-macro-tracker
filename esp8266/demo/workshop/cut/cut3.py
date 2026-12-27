src=open('cut2.py').read(); exec(src[:src.index("if __name__=='__main__':")])
def cell(im,x0,y0,x1,y1,tol=17,holes=60,inner=None):      # one picture on the dark ground
    a=im[y0:y1,x0:x1].astype(np.float32); e=np.concatenate([a[3:10].reshape(-1,3),a[-8:-3].reshape(-1,3)]); bg=np.median(e,0); m=(np.abs(a-bg).max(2)<tol).astype(np.uint8)
    n,l,st,_=cv2.connectedComponentsWithStats(m,connectivity=4); ed=set(np.unique(np.concatenate([l[0],l[-1],l[:,0],l[:,-1]])))-{0}; k=np.ones(m.shape,np.float32)
    for i in range(1,n):
        if i in ed or st[i,4]>holes: k[l==i]=0
    return a,k
def L(a,floor=.17): return np.maximum(light(a),floor*(a[...,2]>60))
def sized(c,w,h,hi,lo=.1,gam=1.,sharp=.35): return shrink(L(c[0]),c[1],w,h,lo,hi,gam,sharp)
def crop(c):
    ys,xs=np.where(c[1]>.5); return c[0][ys.min():ys.max()+1,xs.min():xs.max()+1],c[1][ys.min():ys.max()+1,xs.min():xs.max()+1]
I={n:cv2.imread(U+f+'.png') for n,f in(('land','landscape-day'),('gate','gate-notes-voice'),('stage','logo-curtains-instruments'),('band','orchestra-trumpet-harp-drum-cymbal'),('heads','orchestra-faces'),('strings','orchestra-violin-cello-bass-horn'))}
# logo, curtain
save('logo',[sized(crop(cell(I['stage'],318,2,1455,316)),128,35,.98,.12,.9,.5)])
c=crop(cell(I['stage'],85,325,525,508)); save('curtains',[sized(c,132,54,.72,.06,1.,.3)])
# the gate, four times: asleep, awake, swirl, open
gc=[(4,4,360,323),(367,4,722,323),(730,4,1084,323),(1092,4,1445,323)]; save('gate',[sized(cell(I['gate'],*b,holes=400),54,48,.86) for b in gc])
save('note',[sized(crop(cell(I['gate'],100,350,280,520)),13,15,.95)]); save('notes',[sized(crop(cell(I['gate'],1165,395,1360,520)),18,14,.95)])
q=cell(I['gate'],770,785,1040,1035,holes=1e9); save('voice',[(lambda v:(v[0],np.maximum(v[1],0)))(sized(q,42,39,.95))])
# the band: 0 = waits, 1 = plays
bx=[(5,440),(447,884),(891,1327),(1334,1769)]; by=[(5,440),(447,884)]
for i,n in enumerate(('trumpet','harp','drum','cymbal')): save('friend-'+n,[sized(cell(I['band'],bx[i][0],y0,bx[i][1],y1,holes=700),40,40,.93) for y0,y1 in by])
for i,n in enumerate(('violin','cello','bass','horn')): save('friend-'+n,[sized(cell(I['strings'],x0,y0,x1,y1,holes=900),40,40,.93) for (x0,x1) in [((8,440),(450,884),(893,1326),(1335,1767))[i]] for y0,y1 in((8,439),(448,880))])
# their faces: calm and laughing
hx=[(5,302),(310,605),(613,909),(917,1214)]; hy=[(5,319),(327,641),(649,962),(970,1285)]
def face(i,j): (x0,x1),(y0,y1)=hx[i],hy[j]; return sized(cell(I['heads'],x0,y0,x1,y1,holes=700),42,44,.93)
fr=[]
for r in(0,2):
    for i in range(4):
        for d in(0,1): v,k=face(i,r+d); fr.append((v[2:41],k[2:41]))
save('friend-faces',fr)
# landscape: mountains and forest for the night, better earth
W0=336
for (a,b),n,lo,hi in(((172,302),'mountains',.08,.75),((312,450),'forest',.02,.62)):
    s=cell(I['land'],5,a,1770,b,holes=1e9); save(n,[shrink(L(s[0],.0),s[1],W0,round((b-a)*.19),lo,hi,1.,.3)])
def T16(x,y,w=86,h=86,fl=False):
    a,k=cell(I['land'],x-2,y-10,x+w+2,y+h+6,holes=1e9); a,k=a[10:10+h,2:2+w],k[10:10+h,2:2+w]
    m=(np.abs(I['land'][y:y+h,x:x+w].astype(int)-[24,5,22]).max(2)<17); k=1-m.astype(np.float32); v=L(a,.12); v[m]=0; v,k=shrink(v,k,16,16,.04,.72,1.,.3); return (v[:,::-1],k[:,::-1]) if fl else (v,k)
def solid(t): v,k=t; return v*(k>0),np.ones_like(k)
old=cv2.imread(A+'tiles.png',-1).astype(float)/255; O=lambda i:(old[:,i*16:i*16+16,0],old[:,i*16:i*16+16,3])
g=[T16(110,520),T16(190,520),T16(1268-14,491),T16(1034,491),T16(1560,520)]
g=[(np.where(k>.5,v,.04),np.where((np.arange(16)[:,None]>2)&(k>-1),1,k)) for v,k in g[:2]]+[g[2],g[3]]+[(np.where(k>.5,v,.04),np.where(np.arange(16)[:,None]>2,1,k)) for v,k in g[4:]]
e0=np.concatenate([I['land'][552:600,944:1030]]*1); 
def earth(x,y,fl): a=I['land'][y:y+44,x:x+86].astype(np.float32); a=np.concatenate([a,a[::-1]])[:86]; a=a[:,::-1] if fl else a; v,_=shrink(L(a,.12),np.ones(a.shape[:2],np.float32),16,16,.04,.72,1.,.3); return v,np.ones((16,16))
E1,E2=earth(940,548,False),earth(1700-20 if 0 else 1350,548,True)
v=g[0][0]
def slope(up):
    q=E1[0].copy(); c=np.zeros((16,16)); col=np.concatenate([v,E1[0]])
    for x in range(16):
        s0=15-x if up else x; q[s0:,x]=col[1:1+16-s0,x]; c[max(s0-1,0):,x]=1
        if s0: q[s0-1,x]=.05
    return q,c
save('tiles',g+[E1,E2,O(7),O(8),slope(True),slope(False)])
save('thing-stump',[sized(crop(cell(I['land'],715,745,893,838)),30,16,.85)])
rows=[];cur=None
for n in('logo','curtains','gate','voice','note','notes','friend-trumpet','friend-harp','friend-drum','friend-cymbal','friend-violin','friend-cello','friend-bass','friend-horn','friend-faces','mountains','forest','tiles','thing-stump'):
    a=cv2.imread(A+n+'.png',-1).astype(float); z=a[...,0]*a[...,3]/255+70*(1-a[...,3]/255); z=np.pad(z,((1,2),(1,3)))[:,:500]
    if cur is not None and cur.shape[1]+z.shape[1]<=500: h=max(cur.shape[0],z.shape[0]); cur=np.concatenate([np.pad(t,((0,h-t.shape[0]),(0,0))) for t in(cur,z)],1)
    else:
        if cur is not None: rows.append(cur)
        cur=z
rows.append(cur); cv2.imwrite('preview.png',cv2.resize(np.concatenate([np.pad(r,((0,0),(0,504-r.shape[1]))) for r in rows]).clip(0,255).astype(np.uint8),None,fx=3,fy=3,interpolation=0))
# until there is a picture of its own: CutieDot, but only her shape and the glint of her glasses
p=cv2.imread(A+'cutiedot-poses.png',-1).astype(float)/255; i=2; v,k=p[2:,i*46+4:i*46+40,0][:,::-1],p[2:,i*46+4:i*46+40,3][:,::-1]; k=np.where(k>.4,1,0)*1.; n,l,st,_=cv2.connectedComponentsWithStats((k>0).astype(np.uint8),connectivity=8); b=1+np.argmax(st[1:,4]); k=(l==b)*1.
e=np.zeros_like(v); e[17:25]=1; save('hider',[(np.where((e>0)&(v<.45)&(k>0),1.,.2),k)])
