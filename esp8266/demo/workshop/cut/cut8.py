src=open('cut6.py').read(); i=src.index("sheet('kouzy-trot'"); exec(src[:i])
im=P('kouzy-slopes'); c=im.astype(int); b,g,r=c[...,0],c[...,1],c[...,2]
line=((b>r-10)&(r>42)&(g<r-14)).astype(np.uint8); line=cv2.dilate(line,np.ones((3,3),np.uint8))&((c.max(2)<175)&(b>r-22)).astype(np.uint8); im[line>0]=np.median(im[20:60,20:60].reshape(-1,3),0)
fr=[fit(cell(im,X[i][0],Y[j][0],X[i][1],Y[j][1],holes=700),48/440,48,46,1.04,(4,8)[j]) for j in(0,1) for i in range(4)]
save('kouzy-slope',fr)
z=np.concatenate([np.pad(v*k*255+30*(1-k),2) for v,k in fr],1)
# gentle slopes, three tiles for one step up or down, out of the straight grass
old=cv2.imread(A+'tiles.png',-1)[:,:176]; new=[]
for down in(0,1):
    for k in range(3):
        t=np.zeros((16,16,4),np.uint8)
        for u in range(16):
            n=k*16+u+.5; top=int(round(16-n/3 if not down else n/3)); t[top:,u]=old[:16-top,(k*16+u)%32]
        new.append(t)
cv2.imwrite(A+'tiles.png',np.concatenate([old]+new,1)); t=np.concatenate(new,1).astype(float); t=np.pad(t[...,0]*t[...,3]/255+30*(1-t[...,3]/255),((0,0),(0,z.shape[1]-96)))
cv2.imwrite('preview.png',cv2.resize(np.concatenate([z,t]).clip(0,255).astype(np.uint8),None,fx=4,fy=4,interpolation=0))
