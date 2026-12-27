src=open('cut6.py').read(); i=src.index("sheet('kouzy-trot'"); exec(src[:i])
def take(im,x0,y0,x1,y1,w,h,hi,floor=.0,tol=14,cover=1.35,holes=300,gain=1.,lift=0.):
    a,k=cell(im,x0,y0,x1,y1,holes=holes,tol=tol); v,kk=shrink(np.clip(light(a)*gain+lift,0,1),k,w,h,.1,hi); return np.maximum(v,floor),kk
S=P('forest-layers'); W_=336
def layer(name,y0,y1,h,hi,**o): save(name,[take(S,5,y0,1769,y1,W_,h,hi,**o)])
layer('wood-far',72,139,13,.55); layer('wood-mid',176,296,23,.8); layer('wood-trees',312,488,33,.92); layer('wood-floor',513,624,21,.95)
layer('wood-gate',641,881,46,.95)
N=P('forest-near-dark'); nx=[(8,444),(454,890),(900,1332),(1341,1766)]; ny=[(10,438),(450,878)]
save('near',[take(N,nx[i][0],ny[j][0],nx[i][1],ny[j][1],64,62,1.,holes=1e9,tol=9,gain=1.75) for j in(0,1) for i in range(4)])
D=P('forest-tiles-day')
for n,b,w,h in(('twisted',(608,452,874,672),44,37),('boulder',(1494,280,1758,414),34,17),('bough',(1494,490,1758,662),40,26),('reeds',(620,700,860,860),28,19),('fireflies',(1204,704,1462,860),34,21),('mushrooms',(936,734,1140,858),28,17),('log',(898,272,1176,408),38,19)):
    save('thing-'+n,[take(D,*b,w,h,.95)])
z=[]
for n in('wood-far','wood-mid','wood-trees','wood-floor','wood-gate'):
    a=cv2.imread(A+n+'.png',-1).astype(float); z.append(np.pad(a[...,0]*a[...,3]/255+20*(1-a[...,3]/255),((1,1),(0,512-336))))
a=cv2.imread(A+'near.png',-1).astype(float); z.append(a[...,0]*a[...,3]/255+20*(1-a[...,3]/255))
r=np.full((40,512),20.); x=0
for n in 'twisted boulder bough reeds fireflies mushrooms log'.split():
    a=cv2.imread(A+'thing-'+n+'.png',-1).astype(float); h,w=a.shape[:2]; r[40-h:,x:x+w]=a[...,0]*a[...,3]/255+20*(1-a[...,3]/255); x+=w+4
z.append(r); cv2.imwrite('preview.png',cv2.resize(np.concatenate(z).clip(0,255).astype(np.uint8),None,fx=3,fy=3,interpolation=0))
a=S[641:881,5:1769].astype(np.float32); k=(np.abs(a-np.median(a[100:200,800:950].reshape(-1,3),0)).max(2)>13).astype(np.uint8); n,l,st,_=cv2.connectedComponentsWithStats(1-k,connectivity=4)
for q in range(1,n):
    if st[q,4]<500: k[l==q]=1
v,kk=shrink(light(a),k.astype(np.float32),W_,46,.1,.95); save('wood-gate',[(v,kk)])
