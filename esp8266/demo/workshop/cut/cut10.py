src=open('cut6.py').read(); i=src.index("sheet('kouzy-trot'"); exec(src[:i])
# the scared face of the running fox, stitched on the jumping one
run=P('kouzy-run-scared'); im=P('kouzy-jump-expressive'); src_=(1676,249); poly=np.array([(1604,240),(1622,204),(1650,186),(1712,186),(1737,210),(1741,272),(1722,298),(1650,304),(1622,276)],np.int32)
m=np.zeros(run.shape[:2],np.uint8); cv2.fillPoly(m,[poly],255); dark=np.abs(run.astype(int)-[22,4,20]).max(2)<14; m[dark&(np.mgrid[0:887,0:1774][1]>1728)]=0
to={0:(328,281,-7),1:(766,151,-13),2:(1209,187,-6),3:(1649,297,-7),4:(327,682,1),6:(1189,761,2),7:(1631,756,-2)}
out=im.copy()
for q,(x,y,t) in to.items():
    M=cv2.getRotationMatrix2D(src_,-t,1.); M[:,2]+=[x-src_[0],y-src_[1]]
    w=cv2.warpAffine(run,M,(1774,887),flags=cv2.INTER_NEAREST); mm=cv2.warpAffine(m,M,(1774,887),flags=cv2.INTER_NEAREST); cx0,cx1=X[q%4]; cy0,cy1=Y[q//4]
    body=np.abs(im.astype(int)-[22,4,20]).max(2)>24; body=cv2.morphologyEx(body.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((9,9),np.uint8))>0; s=(mm>0)&body; out[s]=w[s]
cv2.imwrite('stitched.png',out)
fr=[fit(cell(out,X[i][0],Y[j][0],X[i][1],Y[j][1],holes=700),48/440,48,46,1.04,{6:3,7:5}.get(j*4+i,2)) for j in(0,1) for i in range(4)]
save('kouzy-scare',fr)
