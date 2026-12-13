"""Compose two existing lab recordings without resampling or retiming the animation."""
from pathlib import Path
import subprocess,sys
a,b,out=map(Path,sys.argv[1:])
fonts=Path('/usr/share/fonts/opentype/noto')
bold=fonts/'NotoSansCJK-Bold.ttc';regular=fonts/'NotoSansCJK-Regular.ttc'
teal='0x006557';ink='0x282E36';muted='0x736957'
f=['[0:v][1:v]hstack=inputs=2','pad=1440:808:0:84:0xFFFBED','drawbox=x=719:y=84:w=2:h=600:color=0xFFFBED:t=fill']
def label(t,x,y,size,c=ink,em=True,cond=None):
    flt=f"drawtext=fontfile={bold if em else regular}:text='{t}':fontsize={size}:fontcolor={c}:x={x}:y={y}"
    if cond:flt+=":enable='"+cond+"'"
    f.append(flt)
label('PAWSIDE',31,28,27,teal);label('星落 / 动作对照',195,26,27)
label('原版',565,26,26,muted);label('85de4d4',632,32,16,muted,False)
label('候选版',750,26,26,teal);label('相同镜头  /  相同时间轴',1120,30,23,muted,False)
for i,(start,stop,title,detail) in enumerate([
 (0,50,'眼神跟着星星落下','星星落到左下方时，留意瞳孔和鼻尖。'),
 (51,110,'翻一圈，稳稳停下','游戏结束后，右边的小星星保持正脸。'),
 (111,176,'敲键时收回动作','看猫爪如何回到键盘，星星在原地缩小。'),
 (177,356,'小星星先来邀请','星星靠近，小猫转眼、偏头，再抬爪回应。')]):
    when=f'between(n,{start},{stop})'
    label(f'0{i+1}',36,721,41,teal,True,when)
    label(title,122,724,32,ink,True,when)
    label(detail,585,728,26,muted,False,when)
    for j in range(4):f.append(f"drawbox=x={1260+j*38}:y=739:w=30:h=7:color="+(teal if i==j else '0xCDC5B4')+f":t=fill:enable='{when}'")
subprocess.run(['ffmpeg','-nostdin','-y','-v','error','-threads','2','-i',a/'film.mp4','-threads','2','-i',b/'film.mp4','-filter_complex_threads','1','-filter_complex',','.join(f),'-an','-pix_fmt','yuv420p','-c:v','libx264','-threads','2','-crf','16','-preset','veryfast','-movflags','+faststart',out],check=True)
