# Draws the pictures of the demo and writes them as C words. Kouzy: golden fox, glasses, scarf, star halo, very floofy tail.
import cairocffi as cairo, numpy as np, math, sys
from math import pi, sin, cos
OUT=.05; FUR=.66; DARK=.24; WHITE=1.; SCARF=.36
def surf(w,h,s):
    im=cairo.ImageSurface(cairo.FORMAT_ARGB32,w*s,h*s); c=cairo.Context(im); c.scale(s,s); c.set_line_join(cairo.LINE_JOIN_ROUND); c.set_line_cap(cairo.LINE_CAP_ROUND); return im,c
def get(im):
    a=np.frombuffer(bytes(im.get_data()),np.uint8).reshape(im.get_height(),im.get_width(),4).astype(float)/255
    al=a[...,3]; return np.where(al>0,a[...,0]/np.maximum(al,1e-6),0),al
def g(c,v,a=1): c.set_source_rgba(v,v,v,a)
def fill(c,v,line=None,lw=1.6):
    g(c,v)
    if line is None: c.fill()
    else: c.fill_preserve(); g(c,line); c.set_line_width(lw); c.stroke()
def ell(c,x,y,rx,ry,rot=0):
    c.save(); c.translate(x,y); c.rotate(rot); c.scale(rx,ry); c.new_sub_path(); c.arc(0,0,1,0,2*pi); c.restore()
def star(c,x,y,r,rot=-pi/2,inner=.5,n=5):
    for i in range(2*n):
        q=r*(1 if i%2==0 else inner); a=rot+i*pi/n
        (c.line_to if i else c.move_to)(x+q*cos(a),y+q*sin(a))
    c.close_path()
def paw(c,x,y,r,v):
    ell(c,x,y+.28*r,.52*r,.42*r); fill(c,v)
    for dx,dy,rr in((-.62,-.12,.2),(-.24,-.5,.23),(.24,-.5,.23),(.62,-.12,.2)): ell(c,x+dx*r,y+dy*r,rr*r,rr*r*1.25); fill(c,v)
def head(c,blink=False,halo=True):           # 64x64
    if halo:
        star(c,32,8.2,8.2); g(c,OUT); c.set_line_width(4.6); c.stroke(); star(c,32,8.2,7.2); g(c,1); c.set_line_width(2.3); c.stroke()
    for m in(1,-1):                          # ears
        c.save(); c.translate(32,0); c.scale(m,1)
        c.move_to(6,27); c.curve_to(11,18,17,10,24,9); c.curve_to(28,17,28,28,25,37); c.close_path(); fill(c,FUR,OUT,2)
        c.move_to(17,14.5); c.curve_to(20,11,22,10,23.6,9.9); c.curve_to(26,14,26.6,18,26.7,21); c.close_path(); fill(c,DARK)
        c.move_to(13,25); c.curve_to(16,19,19,17,22,16); c.curve_to(24,22,24,28,22,33); c.close_path(); fill(c,.92)
        c.restore()
    c.move_to(32,21)                         # head with cheek fluff
    for m in(1,-1):
        if m==1:
            c.curve_to(46,21,56,28,57,38); c.line_to(62,43); c.line_to(57,45); c.line_to(59,50); c.curve_to(52,57,42,59,32,59)
        else:
            c.curve_to(22,59,12,57,5,50); c.line_to(7,45); c.line_to(2,43); c.line_to(7,38); c.curve_to(8,28,18,21,32,21)
    fill(c,FUR,OUT,2)
    for m in(1,-1):                          # white cheeks
        c.save(); c.translate(32,0); c.scale(m,1); c.move_to(0,46); c.curve_to(4,43,7,46,12,49); c.curve_to(17,51,22,50,25.5,47); c.curve_to(20,56,10,57.6,0,57.6); c.close_path(); fill(c,WHITE); c.restore()
    c.move_to(28,23); c.line_to(32,29); c.line_to(36,23); c.close_path(); fill(c,.95)
    for m in(1,-1):
        c.save(); c.translate(32,0); c.scale(m,1)
        ell(c,13.5,40,9.4,9.4); fill(c,.9)
        if blink:
            c.move_to(8,41); c.curve_to(11,45,16,45,19,41); g(c,OUT); c.set_line_width(2.4); c.stroke()
        else:
            ell(c,13,40.6,5.4,7); fill(c,.07)
            ell(c,13,44,3.4,2.6); fill(c,.45)
        ell(c,13.5,40,9.4,9.4); g(c,.1); c.set_line_width(2.6); c.stroke()
        c.restore()
        if not blink: ell(c,32+m*13-1.8,37,2.3,2.7); fill(c,1)
        ell(c,32+m*23,50,3.2,1.7); fill(c,.5)
    c.move_to(27,38.5); c.curve_to(30,36.6,34,36.6,37,38.5); g(c,.1); c.set_line_width(2.4); c.stroke()
    ell(c,32,48,2.7,1.9); fill(c,.04)
    c.move_to(27,52); c.curve_to(28.5,54.3,31,54.3,32,51.6); c.curve_to(33,54.3,35.5,54.3,37,52); g(c,.1); c.set_line_width(1.5); c.stroke()
def runner(c,ph,w=48,h=32):                  # side view, running to the right, ph 0..1
    FUR=.76
    a=2*pi*ph; bob=1.3*sin(2*a); st=sin(a)
    c.translate(0,bob+1)
    def leg(x,y,sw,v):
        kx=x+4.2*sin(sw); ky=y+4.4+.8*cos(sw); fx=kx+4.2*sin(sw-.5-.5*cos(sw)); fy=ky+3.8*abs(cos(sw*.8))+.4
        for lw,col in((5.4,OUT),(3.4,v)):
            c.move_to(x,y); c.line_to(kx,ky); c.line_to(fx,fy); g(c,col); c.set_line_width(lw); c.stroke()
        c.move_to(fx-.4,fy); c.line_to(fx+1.2,fy+.1); g(c,DARK); c.set_line_width(3); c.stroke()
    s=1.15*st; s2=1.15*sin(a+.9)
    leg(19.5,20.5,-s2,.42); leg(29.5,20.5,s2,.42)
    q=1.8*sin(a-1.)                          # tail: big, white, glowing
    c.move_to(18,19); c.curve_to(14,13-q,9,8-q,3.4,9.5-2*q); c.curve_to(-.4,12-2*q,.4,18-q,4,20.5-q); c.curve_to(8,23.5,14,24,18,21.6); c.close_path(); fill(c,FUR,OUT,1.8)
    c.move_to(8.6,9.3-1.5*q); c.curve_to(6,8.2-2*q,4.4,8.8-2*q,3.4,9.5-2*q); c.curve_to(-.4,12-2*q,.4,18-q,4,20.5-q); c.line_to(6.6,17-q); c.line_to(6.6,14.4-1.2*q); c.line_to(9.4,13-q); c.close_path(); fill(c,1)
    ell(c,24.5,18.2,8.6,5.7,-.1); fill(c,FUR,OUT,1.5)
    ell(c,28,20.7,4.4,2.6,-.2); fill(c,.95)
    leg(20.5,20.8,s,FUR); leg(30.5,20.8,-s,FUR)
    for k,(x,y,xx,yy) in enumerate(((31.6,8.2,28.6,2.2),(36,7.6,35.4,1.2))):   # ears
        c.move_to(x-2.6,y+1.4); c.line_to(xx,yy); c.line_to(x+3,y); c.close_path(); fill(c,FUR if k else .45,OUT,1.6)
        c.move_to(xx,yy); c.line_to(xx+.2,yy+3); c.line_to(xx+1.6,yy+2.6); c.close_path(); fill(c,DARK)
    ell(c,35,12.4,6.6,5.9); fill(c,FUR,OUT,1.8)
    c.move_to(39.6,11.2); c.curve_to(43,12.4,45.6,13.8,45.8,15); c.curve_to(44,17.4,39,18.2,34.6,17.6); c.curve_to(36.4,15.6,38,14.6,39.4,14.4); c.close_path(); fill(c,1,OUT,1.2)
    ell(c,45.2,14.2,1.2,1.); fill(c,.04)
    ell(c,38.2,11.6,1.3,1.9); fill(c,.05); ell(c,37.9,11,.55,.7); fill(c,1)
    ell(c,38.1,11.6,3.1,3.1); g(c,.08); c.set_line_width(1.1); c.stroke(); c.move_to(35,11.4); c.line_to(31.6,10.4); c.stroke()
    f=1.5*sin(a+.6)                          # scarf in the wind
    c.move_to(29.6,16.8); c.curve_to(26,15+f,22,17-f,17.6,13.6+f); c.line_to(18.8,17.4+f); c.curve_to(23,20-f,26,18.6+f,30,19.8); c.close_path(); fill(c,.5,OUT,1.2)
    c.move_to(29.4,15.8); c.curve_to(31,18.6,34,19.4,37.4,18.6); g(c,OUT); c.set_line_width(5); c.stroke_preserve(); g(c,.5); c.set_line_width(3); c.stroke()
def down(im,s):
    v,a=get(im); h,w=v.shape; r=lambda z:z.reshape(h//s,s,w//s,s).mean((1,3))
    A=r(a); return np.where(A>0,r(v*a)/np.maximum(A,1e-6),0),A
def sprite(w,h,f,scale=1.):
    im,c=surf(w,h,16); c.scale(scale,scale); f(c); return down(im,16)
def tile(n,bg,f):
    im,c=surf(n,n,16); g(c,bg); c.paint(); f(c); return down(im,16)[0]
S={}
S['head']=sprite(48,48,lambda c:head(c),.75); S['wink']=sprite(48,48,lambda c:head(c,True),.75)
for i in range(6): S[f'run{i}']=sprite(48,32,lambda c:runner(c,i/6))
T={}
def frame(c,v): c.rectangle(1.5,1.5,61,61); g(c,v); c.set_line_width(3); c.stroke()
T['fox']=tile(64,.2,lambda c:(frame(c,.8),c.translate(5,5),c.scale(.85,.85),head(c)))
T['paw']=tile(64,.78,lambda c:(frame(c,.1),paw(c,32,33,25,.12)))
T['paws']=tile(64,.12,lambda c:(paw(c,16,16,15,.95),paw(c,48,48,15,.6)))
