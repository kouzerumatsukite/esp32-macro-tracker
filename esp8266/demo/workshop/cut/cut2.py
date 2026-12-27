import re
src=open('cutall.py').read(); exec(src[:src.index("fox('walk',48")])
def grid(file,cols,rows):
    im=cv2.imread(U+file+'.png'); H_,W_=im.shape[:2]; line=(np.abs(im.astype(int)-[95,45,85]).max(2)<45)
    def cuts(prof,n,size):                # where the purple lines are
        idx=np.where(prof>.55)[0]; groups=np.split(idx,np.where(np.diff(idx)>20)[0]+1); return groups
    gx=[(g[0],g[-1]) for g in cuts(line.mean(0),cols,W_)]; gy=[(g[0],g[-1]) for g in cuts(line.mean(1),rows,H_)]
    def edges(g,n,size):
        g=[x for x in g]; 
        if g[0][0]>size/n/2: g=[(0,0)]+g
        if g[-1][1]<size-size/n/2: g=g+[(size-1,size-1)]
        return [(g[i][1]+3,g[i+1][0]-2) for i in range(len(g)-1)]
    ex,ey=edges(gx,cols,W_),edges(gy,rows,H_); print(file,ex,ey); out=[]
    for y0,y1 in ey:
        for x0,x1 in ex:
            a=im[y0:y1,x0:x1].astype(np.float32); bg=np.median(np.concatenate([a[4:12].reshape(-1,3),a[:,4:12].reshape(-1,3)]),0); m=(np.abs(a-bg).max(2)<17).astype(np.uint8)
            n,l,st,_=cv2.connectedComponentsWithStats(m,connectivity=4); e=set(np.unique(np.concatenate([l[0],l[-1],l[:,0],l[:,-1]])))-{0}; k=np.ones(m.shape,np.float32)
            for i in range(1,n):
                if i in e or (st[i,1]<75 and st[i,4]>40): k[l==i]=0
            k[:3]=0; k[-3:]=0; k[:,:3]=0; k[:,-3:]=0; out.append((a,k))
    return out
def lit_(a): v=light(a); return np.maximum(v,.17*(a[...,2]>60))
def fit(c,scale,w,h,hi,foot=None):       # same scale for every frame, feet and middle stay where they are
    a,k=c; sh,sw=round(a.shape[0]*scale),round(a.shape[1]*scale); v,kk=shrink(lit_(a),k,sw,sh,.11,hi); V=np.zeros((h,w));K=np.zeros((h,w)); x0=(w-sw)//2; y0=h-sh+(foot or 0)
    for y in range(h):
        for x in range(w):
            if 0<=y-y0<sh and 0<=x-x0<sw: V[y,x]=v[y-y0,x-x0]; K[y,x]=kk[y-y0,x-x0]
    return V,K
if __name__=='__main__':
    walk=grid('cutiedot-walk-upright',4,2); kp=grid('kouzy-poses',4,3); cp=grid('cutiedot-poses',4,3)
    s=48/383; save('cutiedot-walk',[fit(c,s,44,46,.93,4) for c in walk])
    s=46.5/362
    def poses(cells,hi):                 # boots on one line; the jumper keeps the line of his neighbour
        fr=[];low=0
        for i,(a,k) in enumerate(cells):
            if i!=11: ys=np.where(k[:,130:240].max(1)>.5)[0]; low=ys[-1]
            fr.append(fit((a,k),s,46,46,hi,round((a.shape[0]-low)*s)-2))
        return fr
    save('kouzy-poses',poses(kp,1.04)); save('cutiedot-poses',poses(cp,.93))
    # portraits: the heads of the poses
    def heads(cells,hi,boxes):
        fr=[]
        for i,(x,y) in boxes:
            a,k=cells[i]; w,h=212,197; y=max(y,0); x=max(x,0); v,kk=shrink(lit_(a[y:y+h,x:x+w]),k[y:y+h,x:x+w],42,39,.11,hi); fr.append((v,kk))
        return fr
    cb=[(i,p) for i,p in enumerate([(82,44),(108,44),(82,44),(82,44),(82,44),(76,58),(82,44),(82,44),(82,44),(76,58),(66,58),(82,40)])]
    save('cutiedot-faces',heads(cp,.93,cb))
    old=cv2.imread(A+'kouzy-faces.png',-1).astype(float)/255
    if old.shape[1]>=56*8 and old.shape[0]==56: o=[(old[9:48,i*56+5:i*56+47,0],old[9:48,i*56+5:i*56+47,3]) for i in range(8)]; np.save('oldfaces.npy',np.array(o))
    o=[tuple(x) for x in np.load('oldfaces.npy')]
    save('kouzy-faces',o+heads(kp,1.04,[(4,(74,56)),(6,(82,28)),(7,(74,56)),(9,(82,44)),(10,(82,44)),(2,(82,40))]))
    rows=[]
    for n in('cutiedot-walk','kouzy-poses','cutiedot-poses','cutiedot-faces','kouzy-faces'):
        a=cv2.imread(A+n+'.png',-1).astype(float); v=a[...,0]*a[...,3]/255+70*(1-a[...,3]/255); rows.append(np.pad(v,((1,2),(0,620-v.shape[1]))))
    cv2.imwrite('preview.png',cv2.resize(np.concatenate(rows).clip(0,255).astype(np.uint8),None,fx=3,fy=3,interpolation=0))
