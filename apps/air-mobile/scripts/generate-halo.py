"""Original AIR Halo HUD sprites, deterministic and fully transparent.
No third-party character assets. Render at supersampled resolution for crisp UI.
Requires Pillow only to regenerate; runtime uses committed PNGs.
"""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFilter
OUT = Path(__file__).resolve().parents[1] / 'assets' / 'halo'
OUT.mkdir(exist_ok=True)
S = 320
SS = 3
W = S * SS
C = W / 2
MINT = (160, 255, 238, 255)
SILVER = (221, 247, 241, 255)
ACCENT = (255, 191, 105, 255)
TEAL = (69, 182, 167, 255)
OUTLINE = (20, 48, 45, 224)

def make(i):
    progress=min(i,6)/6
    ease=progress*progress*(3-2*progress)
    radius=(50+75*ease)*SS
    img=Image.new('RGBA',(W,W))
    glow=Image.new('RGBA',(W,W))
    d=ImageDraw.Draw(img)
    g=ImageDraw.Draw(glow)
    def arc(r,a,b,col,w=1.6,lum=True):
        box=(C-r,C-r,C+r,C+r); width=max(1,round(w*SS))
        # Thin charcoal underlay maintains contrast over light and dark apps.
        d.arc(box,a,b,fill=OUTLINE,width=width+2*SS)
        d.arc(box,a,b,fill=col,width=width)
        if lum:g.arc(box,a,b,fill=(*col[:3],100),width=width+2*SS)
    def line(coords,col,w=1.4,lum=True):
        width=max(1,round(w*SS)); d.line(coords,fill=OUTLINE,width=width+2*SS);d.line(coords,fill=col,width=width)
        if lum:g.line(coords,fill=(*col[:3],110),width=width+2*SS)
    def pt(r,a):
        return (C+r*math.cos(math.radians(a)),C+r*math.sin(math.radians(a)))
    # A sparse outer ring that blossoms into an active instrumentation HUD.
    rot=35 if i==8 else 0
    for a,b in ((-166,-103),(-88,-23),(14,74),(87,154)):
        arc(radius,a+rot,b+rot,MINT if i else TEAL,1.9 if i else 1.5)
    for a,b in ((-172,-116),(-76,-13),(8,72),(108,169)):
        arc(radius*.82,a-rot,b-rot,SILVER,1.4)
    if progress>.05:
        for j in range(48):
            a=j*7.5+rot
            if j%3==0:
                line([pt(radius*1.035,a),pt(radius*(1.08 if j%6==0 else 1.055),a)],TEAL,1.15,False)
        for a,b in ((-173,-148),(-26,-1),(7,32),(155,180)):
            arc(radius*.93,a,b,ACCENT,2.1)
        for a in (-90,0,90,180):
            line([pt(radius*.66,a),pt(radius*.75,a)],TEAL,1.2)
    if i==0:
        line([(C-12*SS,C),(C+12*SS,C)],MINT,1.7)
        d.ellipse((C-2.5*SS,C-2.5*SS,C+2.5*SS,C+2.5*SS),fill=SILVER)
    else:
        # Original waveform. Frame 6 is the low/listening state, frame 7
        # the stronger voiced state; real native RMS may switch between them.
        amps=[2,3,5,9,4,15,23,36,62,49,75,40,58,34,19,25,10,6,4,3,2]
        active=1.13 if i==7 else .56 if i==8 else .7
        for j,amp in enumerate(amps):
            x=C+(j-10)*radius*.048
            h=max(2*SS,amp*SS*ease*active*.68)
            col=ACCENT if i==8 and j in (7,10,13) else SILVER
            line([(x,C-h/2),(x,C+h/2)],col,1.8 if j%3==0 else 1.35)
        line([(C-radius*.64,C),(C-radius*.54,C)],TEAL,1.5)
        line([(C+radius*.54,C),(C+radius*.64,C)],TEAL,1.5)
    glow=glow.filter(ImageFilter.GaussianBlur(3*SS))
    out=Image.alpha_composite(glow,img)
    return out.resize((S,S),Image.Resampling.LANCZOS)

for i in range(9): make(i).save(OUT / f'halo_{i:02d}.png', optimize=True)
