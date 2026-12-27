#!/usr/bin/env bash
# The whole demo as a film: out/overture.mp4. Run look.sh first, it renders the pictures and the sound. Needs ffmpeg.
set -euo pipefail; cd "$(dirname "$0")/out"
python3 - <<'P' | ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s 768x384 -r 50.08 -i - -f s16le -ar 48077 -ac 1 -i s.raw -af "volume=6dB,afade=t=out:st=176:d=1.4" -c:v libx264 -preset fast -tune animation -crf 27 -pix_fmt yuv420p -c:a aac -b:a 160k -shortest -movflags +faststart overture.mp4
import numpy as np,cv2,sys
f=np.memmap('v.raw',np.uint8,'r').reshape(-1,64,128)
l=((np.arange(256)/255)**(1/2.2)*255)
lb=np.stack([l*.52,l*.85,l],1).astype(np.uint8); ly=np.stack([l,l*.85,l*.2],1).astype(np.uint8)
grid=np.ones((384,768),bool); grid[5::6]=False; grid[:,5::6]=False
m=(grid*255).astype(np.uint8); m=cv2.merge([m,m,m])
for k in range(len(f)):
    a=lb[f[k]].copy(); a[:16]=ly[f[k][:16]]
    a=cv2.resize(a,None,fx=6,fy=6,interpolation=cv2.INTER_NEAREST); d=cv2.addWeighted(a,.62,a,0,0); d=np.where(grid[...,None],a,d) if False else cv2.bitwise_or(cv2.bitwise_and(a,m),cv2.bitwise_and(d,cv2.bitwise_not(m)))
    sys.stdout.buffer.write(d.tobytes())
P
