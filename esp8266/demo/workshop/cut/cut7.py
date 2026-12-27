src=open('cut6.py').read(); i=src.index("sheet('kouzy-trot'"); exec(src[:i])
def shine(a,k):                                  # a black clarinet in a black wood: make it silver-grey, or nobody sees it
    g=a.max(2)-a.min(2); s=((a.min(2)>125)&(g<62)).astype(np.uint8); s[:236,:328]=0; n,l,st,_=cv2.connectedComponentsWithStats(cv2.dilate(s,np.ones((27,27),np.uint8)),connectivity=8)
    best=max(range(1,n),key=lambda q:(s*(l==q)).sum(),default=0)
    if not best or (s*(l==best)).sum()<150: return a,k
    p=np.argwhere(s*(l==best))[:,::-1].astype(np.int32); m=np.zeros(k.shape,np.uint8); cv2.fillConvexPoly(m,cv2.convexHull(p),1); (cx,cy),(u,v),t=cv2.minAreaRect(p); m=cv2.dilate(m,np.ones((15,15),np.uint8))
    vx,vy,px_,py_=cv2.fitLine(p,cv2.DIST_L2,0,.01,.01).ravel(); yy,xx=np.mgrid[0:k.shape[0],0:k.shape[1]]; along=(xx-px_)*vx+(yy-py_)*vy; off=np.abs(-(xx-px_)*vy+(yy-py_)*vx); t=(p-[px_,py_])@[vx,vy]
    m|=((along>t.min()-34)&(along<t.max()+8)&(off<10)).astype(np.uint8)
    m[:236,:322]=0; dark=(a.max(2)<85)&(m>0)&(k>0); a=a.copy(); a[dark]=[128,128,128]; bright=(s>0)&(m>0); a[bright]=[255,255,255]; return a,k
def sheet(f,out,hi,first=0):
    im=P(f); fr=[]
    for j in range(2):
        for i in range(4):
            c=cell(im,X[i][0],Y[j][0],X[i][1],Y[j][1],holes=700)
            if j*4+i>=first: c=shine(*c)
            fr.append(fit(c,48/440,48,46,hi,2))
    save(out,fr)
sheet('kouzy-clarinet-pull','kouzy-pull',1.04,3); sheet('kouzy-clarinet-ready','kouzy-ready',1.04); sheet('kouzy-clarinet-play','kouzy-play',1.04)
rows=[]
for n in('kouzy-pull','kouzy-ready','kouzy-play'):
    a=cv2.imread(A+n+'.png',-1).astype(float); rows.append(np.pad(a[...,0]*a[...,3]/255+30*(1-a[...,3]/255),2))
cv2.imwrite('preview.png',cv2.resize(np.concatenate(rows).clip(0,255).astype(np.uint8),None,fx=4,fy=4,interpolation=0))
im=P('kouzy-clarinet-play'); fr=[]
for j in range(2):
    for i in range(4):
        a,k=shine(*cell(im,X[i][0],Y[j][0],X[i][1],Y[j][1],holes=700)); a=a[148:374,122:366]; k=k[148:374,122:366]; v,kk=shrink(L(a),k,42,39,.1,1.04); fr.append((v,kk))
save('kouzy-solo',fr); z=[np.pad(v*k*255+30*(1-k),2) for v,k in fr]; cv2.imwrite('preview.png',cv2.resize(np.concatenate([np.concatenate(z[:4],1),np.concatenate(z[4:],1)]).clip(0,255).astype(np.uint8),None,fx=6,fy=6,interpolation=0))
