src=open('cut6.py').read(); i=src.index("sheet('kouzy-trot'"); exec(src[:i])
rows=[]
for f,n in(('kouzy-jump-expressive','kouzy-jump'),('kouzy-jump-calm','kouzy-hop')):
    im=P(f); fr=[fit(cell(im,X[i][0],Y[j][0],X[i][1],Y[j][1],holes=700),48/440,48,46,1.04,{6:3,7:5}.get(j*4+i,2)) for j in(0,1) for i in range(4)]
    save(n,fr); rows.append(np.concatenate([np.pad(v*k*255+30*(1-k),2) for v,k in fr],1))
cv2.imwrite('preview.png',cv2.resize(np.concatenate(rows).clip(0,255).astype(np.uint8),None,fx=4,fy=4,interpolation=0))
