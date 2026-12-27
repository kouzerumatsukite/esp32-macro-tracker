#!/usr/bin/env bash
# A sheet of stills at the given beats: ./look.sh 49 52 146     -> out/look.png       (builds the PC version first, with sanitizers)
set -euo pipefail; cd "$(dirname "$0")"; mkdir -p out; demo=../..
OUT_DIR="$PWD/out" PC=1 SANITIZE=1 "$demo/build.sh" overture | tail -1; (cd out && ./overture/host v.raw s.raw 4)
python3 - "$@" <<'P'
import sys,json,cv2,numpy as np
v=np.memmap('out/v.raw',np.uint8,'r').reshape(-1,64,128); r=json.load(open('../../overture/beats.json')); t=[]
for a in sys.argv[1:]:
    b=float(a); i=int(b); ms=r[i]+(r[min(i+1,len(r)-1)]-r[i])*(b-i); f=v[min(int(ms*.05008)+1,len(v)-1)]
    l=(f/255.)**(1/2.2); c=np.where(np.arange(64)[:,None,None]<16,np.array([.2,.85,1])*l[...,None],np.array([1,.85,.52])*l[...,None])
    c=cv2.resize((c*255).astype(np.uint8),None,fx=3,fy=3,interpolation=0); cv2.putText(c,a,(330,186),0,.4,(80,80,255),1); t.append(cv2.copyMakeBorder(c,3,3,3,3,0,value=(60,60,60)))
while len(t)%4: t.append(t[0]*0)
cv2.imwrite('out/look.png',np.concatenate([np.concatenate(t[k:k+4],1) for k in range(0,len(t),4)]))
P
echo out/look.png
