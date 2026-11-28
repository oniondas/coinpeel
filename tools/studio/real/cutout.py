import cv2, numpy as np, glob, os, sys
def fill(m):
    h,w=m.shape; ff=m.copy(); msk=np.zeros((h+2,w+2),np.uint8); cv2.floodFill(ff,msk,(0,0),255); return m|cv2.bitwise_not(ff)
def largest(m):
    n,l,st,_=cv2.connectedComponentsWithStats(m)
    if n<2: return None
    i=1+np.argmax(st[1:,4]); return (l==i).astype(np.uint8)*255
def cut_wg(im):
    lab=cv2.cvtColor(im,cv2.COLOR_BGR2LAB).astype(np.int16); L=lab[...,0]; C=np.hypot(lab[...,1]-128,lab[...,2]-128)
    fg=((C>14)|(L<70)).astype(np.uint8)*255        # garments: coloured or darker than tiles/lines
    fg=cv2.morphologyEx(fg,cv2.MORPH_OPEN,np.ones((9,9),np.uint8)); fg=cv2.morphologyEx(fg,cv2.MORPH_CLOSE,np.ones((15,15),np.uint8))
    h,w=fg.shape; fg[:, :int(w*0.06)]=0; fg[int(h*0.9):,:]=0   # rig at the left edge, phone holder at the bottom
    m=largest(fg); return None if m is None else fill(m)
def cut_white(im):
    d=255-im.min(axis=2).astype(np.int16); lab=cv2.cvtColor(im,cv2.COLOR_BGR2LAB).astype(np.int16); C=np.hypot(lab[...,1]-128,lab[...,2]-128)
    fg=((d>18)|(C>10)).astype(np.uint8)*255; fg=cv2.morphologyEx(fg,cv2.MORPH_CLOSE,np.ones((7,7),np.uint8)); fg=cv2.morphologyEx(fg,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    m=largest(fg); return None if m is None else fill(m)
th=[]
for kind in ['tshirt','shorts','socks']:
    for f in sorted(glob.glob(f'/tmp/cp/garm/{kind}/*.jpg')):
        im=cv2.imread(f); m=cut_wg(im) if kind!='socks' else cut_white(im)
        if m is None: continue
        x,y,w,h=cv2.boundingRect(m); a=m.sum()/255
        if a < 0.03*m.size or x<=1 or y<=1 or x+w>=m.shape[1]-1 or y+h>=m.shape[0]-1: continue
        m=cv2.GaussianBlur(m,(3,3),0); rgba=np.dstack([im,m])[y:y+h,x:x+w]
        name=f'{kind}_{os.path.basename(f)[:-4]}'; cv2.imwrite(f'/tmp/cp/garm/cut/{name}.png',rgba)
        vis=im.copy(); vis[m<128]=(vis[m<128]*0.25+np.array([0,0,190])*0.75).astype(np.uint8)
        vis=cv2.resize(vis,(256,int(256*im.shape[0]/im.shape[1]))); vis=cv2.copyMakeBorder(vis,0,max(0,342-vis.shape[0]),0,0,cv2.BORDER_CONSTANT)[:342]
        cv2.putText(vis,name[-12:],(3,14),0,0.45,(0,255,255),1); th.append(vis)
print(len(th))
for i in range(0,len(th),40):
    ch=th[i:i+40]
    while len(ch)%8: ch.append(np.zeros_like(th[0]))
    cv2.imwrite(f'/tmp/cp/garm/qc_{i//40}.jpg',np.vstack([np.hstack(ch[j:j+8]) for j in range(0,len(ch),8)]))
