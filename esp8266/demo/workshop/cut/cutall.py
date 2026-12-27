# Cuts Kouzy's sheets into the PNGs of overture/art (grey + cover), at the size of the screen.
import sys; sys.path.insert(0,'.')
from cut import *
A='../../overture/art/'
def save(name,frames):
    v=np.concatenate([f[0] for f in frames],1); k=np.concatenate([f[1] for f in frames],1); g=np.round(np.clip(v,0,1)*255).astype(np.uint8); cv2.imwrite(A+name+'.png',cv2.merge([g,g,g,np.round(np.clip(k,0,1)*255).astype(np.uint8)])); print(name,len(frames),frames[0][0].shape[::-1])
def shrink(v,k,w,h,lo=.1,hi=.85,gam=1.,sharp=.35):
    kk=cv2.resize(k.astype(np.float32),(w,h),interpolation=cv2.INTER_AREA); q=cv2.resize((v*k).astype(np.float32),(w,h),interpolation=cv2.INTER_AREA)/np.maximum(kk,1e-3)
    q=np.clip((q-lo)/(hi-lo),0,1)**gam; q=np.clip(q+sharp*(q-cv2.GaussianBlur(q,(0,0),1)),0,1); return q,np.where(kk>.12,np.clip(kk*1.15,0,1),0)
def fox(name,size,out,hi,pick=range(8),box=None):
    c=cells(name); fr=[]
    for i in pick:
        a,k=c[i]; v=light(a)
        v=np.maximum(v,.17*(a[...,2]>60))        # boots and dark fur stay visible
        fr.append(shrink(v,k,size,size,.11,hi))
    if box: x,y,w,h=box; fr=[(f[0][y:y+h,x:x+w],f[1][y:y+h,x:x+w]) for f in fr]
    save(out,fr)
fox('walk',48,'kouzy-walk',1.04,box=(2,0,40,44)); fox('idle',48,'kouzy-idle',1.04,box=(4,0,36,44)); fox('front',48,'kouzy-front',1.04,box=(8,0,32,44)); fox('back',48,'kouzy-back',1.04,box=(10,0,30,44))
fox('pale',48,'cutiedot-front',.93,box=(8,0,32,44)); fox('paleback',48,'cutiedot-back',.97,box=(8,0,32,44)); fox('face',56,'kouzy-faces',1.04,box=(0,0,56,56))
# the landscape
im=cv2.imread(U+F['land']+'.png').astype(np.float32); W0=344
for (a,b),n,lo,hi,g in(((29,224),'sky-night',.40,.95,1.1),((255,435),'hills-day',.55,.95,1.35),((465,653),'trees-pink',.36,1.0,1.25),((700,858),'ground',.36,1.02,1.25)):
    s=im[a:b,29:1745]; v=light(s); h=round((b-a)*.2); k=np.ones(v.shape,np.float32)
    if n in('trees-pink','ground'):
        white=(s.min(2)>246).astype(np.uint8); c,l,st,_=cv2.connectedComponentsWithStats(white,connectivity=4); top=set(np.unique(l[0]))-{0}; k[np.isin(l,list(top))]=0
        for i in range(1,c):
            if st[i,4]>90 and np.median(s[l==i].min(1))>251: k[l==i]=0
        k=cv2.erode(k,np.ones((3,3)))
    save(n,[shrink(v,k,W0,h,lo,hi,g,.3)])
# pieces of the colour sheets
def piece(sheet,box,w,h,lo=.1,hi=.9,gam=1.):
    x,y,bw,bh=box; m=cv2.imread(f'{U}{sheet}.png')[max(y-4,0):y+bh+4,max(x-4,0):x+bw+4].astype(np.float32)
    bg=((m.min(2)>228)&(m.max(2)-m.min(2)<14)).astype(np.uint8); c,l,st,_=cv2.connectedComponentsWithStats(bg,connectivity=4); e=set(np.unique(np.concatenate([l[0],l[-1],l[:,0],l[:,-1]])))-{0}
    k=1-np.isin(l,list(e)).astype(np.float32); k=cv2.erode(k,np.ones((3,3))); return shrink(light(m),k,w,h,lo,hi,gam)
K='early-kouzy-colour'; D='early-pale-fox-colour'
def big(f,least=40):                  # drop loose crumbs
    v,k=f; c,l,st,_=cv2.connectedComponentsWithStats((k>.2).astype(np.uint8),connectivity=8); k=k.copy()
    for i in range(1,c):
        if st[i,4]<least: k[l==i]=0
    return v,k
gate=big(piece(K,(1219,874,300,115),124,48),60); gate[1][13:,49:77]=0; save('gate',[gate])
def dark(f): v,k=f; k=k.copy(); k[v>.8]=0; return np.minimum(v,.62),k
save('pines-near',[dark(piece(K,(24,907,315,83),128,36,.1,.62))]); save('pines-far',[dark(piece(K,(355,922,347,67),144,28,.1,.75))])
def lit(f): return np.ones_like(f[0]),np.clip(f[1]*1.2,0,1)
save('paw',[piece(D,(1107,610,54,49),12,11)]); save('note',[lit(piece(K,(336,643,45,42),12,12))]); save('notes',[lit(piece(K,(437,637,45,42),12,12))])
save('cutiedot-faces',[piece(D,(x,432,112,95),38,32,.1,.97) for x in(15,140,263,385,509,632,757,882)])
# things that stand on the ground: they may be up to 48 x 48
for name,sheet,box,w,h in(('thing-flower',K,(1025,711,108,83),22,17),('thing-lily',D,(444,787,62,74),13,16),('thing-mushroom',D,(527,803,60,56),13,12),('thing-bush',K,(492,723,116,72),26,16),('thing-fern',D,(777,839,107,61),24,14),('thing-rock',K,(362,730,109,65),24,14),
    ('thing-sign',K,(775,711,81,84),24,25),('thing-fence',K,(632,734,127,61),30,15),('thing-tree',K,(1173,654,153,141),46,43),('thing-cherry',K,(1353,651,152,143),46,43),('thing-oak',D,(685,706,122,142),40,46),('thing-pine',D,(913,703,105,149),36,50)):
    save(name,[big(piece(sheet,box,w,h,.1,.8 if 'pine' in name or 'oak' in name or 'fern' in name else .9),12)])
# tiles, 16 x 16
def part(sheet,box,flip=False):
    x,y,w,h=box; m=cv2.imread(f'{U}{sheet}.png')[y:y+h,x:x+w].astype(np.float32); return m[::-1] if flip else m
def tile(m,lo=.1,hi=.8):
    bg=((m.min(2)>228)&(m.max(2)-m.min(2)<14)).astype(np.uint8); c,l,st,_=cv2.connectedComponentsWithStats(bg,connectivity=4); e=set(np.unique(l[0]))-{0}; k=1-np.isin(l,list(e)).astype(np.float32); return shrink(light(m),k,16,16,lo,hi,1.,.3)
g1=part(K,(33,745,76,48)); g2=part(K,(136,733,80,60)); g3=part(K,(243,717,100,80)); d=part(K,(36,772,72,20))
dirt=np.concatenate([d[:,8:63],d[::-1,8:63],d[:15,8:63]]); dirt2=np.concatenate([d[::-1,14:69],d[:,14:69],d[::-1,14:69][:15]])
stone=part(D,(145,822,95,48)); stone=cv2.resize(stone,(55,55)); top=part(D,(145,796,92,60))
T=[tile(g1[:,14:62]),tile(g1[:,20:68][:,::-1]),tile(g1[:,:48]),tile(g1[:,28:]),tile(g2[6:58,14:66]),tile(dirt),tile(dirt2),tile(stone),tile(top)]
v,k=T[0]                               # slopes: the grass tile, sheared, over earth
def slope(up):
    q=T[5][0].copy(); c=np.zeros((16,16))
    for x in range(16):
        s0=15-x if up else x
        q[s0:,x]=np.concatenate([v[:,x],T[5][0][:,x]])[2:2+16-s0]; c[max(s0-1,0):,x]=1; q[max(s0-1,0),x]=.05
    return q,c
T+=[slope(True),slope(False)]
# earth goes under every full tile, so nothing shines through the bottom
save('tiles',T)
# the one-bit sheets already have their cover
def bit(sheet,box,w,h,lift=.86):
    x,y,bw,bh=box; m=cv2.imread(f'{U}{sheet}.png',-1)[y:y+bh,x:x+bw].astype(np.float32)/255; return shrink(m[...,:3].mean(2)*lift,(m[...,3]>.35).astype(np.float32),w,h,.02,.95,1.,.2)
def mid(f,w):
    f=big(f,25); v,k=f; k=k.copy(); k[:12,30:]=0; n=w-v.shape[1]; return np.pad(v,((0,0),(n//2,n-n//2))),np.pad(k,((0,0),(n//2,n-n//2)))
S='early-kouzy-mono'; C='early-pale-fox-mono'
save('kouzy-clarinet',[mid(bit(S,(x,574,w,120),round(w*.4),48),38) for x,w in((34,92),(136,82),(219,83),(301,82))])
save('kouzy-asleep',[bit(S,(1634,418,110,104),42,40,.74)]); save('cutiedot-asleep',[bit(C,(1596,466,126,84),46,31,.95)])
