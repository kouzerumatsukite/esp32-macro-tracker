# Cuts the sheets: cover (0..1) and light (0..1), as floats at the sheet's own size.
import cv2,numpy as np
U=__import__('os').environ.get('SHEETS','../sheets').rstrip('/')+'/'; F={'face':'kouzy-faces','idle':'kouzy-idle','walk':'kouzy-walk-upright','front':'kouzy-front','paleback':'cutiedot-back','back':'kouzy-back','pale':'cutiedot-front','land':'landscape-strips'}
def cells(name):
    im=cv2.imread(U+F[name]+'.png'); out=[]
    for r in range(2):
        for c in range(4):
            a=im[r*443+4+(r>0):r*443+440, c*443+5+(c>0):c*443+440+(c>0)].astype(np.float32); a=a[:434,:434]
            bg=np.median(np.concatenate([a[:8].reshape(-1,3),a[:,:8].reshape(-1,3)]),0); d=np.abs(a-bg).max(2)
            m=(d<17).astype(np.uint8); n,l,st,_=cv2.connectedComponentsWithStats(m,connectivity=4)
            edge=set(np.unique(np.concatenate([l[0],l[-1],l[:,0],l[:,-1]])))
            keep=np.ones(m.shape,np.float32)
            for i in range(1,n):
                if i in edge or (st[i,1]<95 and st[i,4]>60): keep[l==i]=0
            out.append((a,keep))
    return out
def light(a):                       # how bright a colour should look on one-colour glass
    b,g,r=a[...,0]/255,a[...,1]/255,a[...,2]/255; return .40*r+.50*g+.10*b
