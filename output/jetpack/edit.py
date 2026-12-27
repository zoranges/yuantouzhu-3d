"""60 s at 24 fps. Inputs are the seven original 1920x1080 engine renders."""
from pathlib import Path
import subprocess, os, imageio_ffmpeg, re, time, sys
os.chdir(Path(__file__).resolve().parent)
ff=imageio_ffmpeg.get_ffmpeg_exe()
clips=['lift','lagoon','beacon','bloom','harbor','islands','home']
counts=[360,144,144,216,144,192,288]
master='云游鼋头渚-v7步行与喷气飞行高清版.mp4'
upload='云游鼋头渚-v7步行与喷气飞行宣传片.mp4'
def run(*args):
    subprocess.run([ff,'-hide_banner','-loglevel','error','-nostdin','-y',*args],check=True)
def build():
    args=[]
    graph=[]
    for i,(name,n) in enumerate(zip(clips,counts)):
        src=Path('shots/'+name+'.mp4')
        deadline=time.time()+540
        while not src.exists() and time.time()<deadline:time.sleep(3)
        assert src.is_file(),name
        args+=['-threads','2','-i',str(src)]
        graph.append(f'[{i}:v]trim=end_frame={n},settb=1/24,setpts=N,format=yuv420p[v{i}]')
    graph.extend(['[v0][v1]concat=n=2:v=1:a=0,fps=24,settb=1/24,setpts=N[begin]',
                  '[v5][v6]concat=n=2:v=1:a=0,fps=24,settb=1/24,setpts=N[end]'])
    cur='begin'
    total=sum(counts[:2])
    for i,(label,count) in enumerate([('v2',counts[2]),('v3',counts[3]),('v4',counts[4]),('end',sum(counts[5:]))]):
        graph.append(f'[{cur}][{label}]xfade=transition=fade:offset={(total-12)/24:.6f}:duration=0.5[m{i}]')
        total+=count-12
        cur=f'm{i}'
    assert total==1440
    graph.append(f'[{cur}]fade=in:0:14,fade=out:1417:22,setsar=1,split=2[movie][upload]')
    base=['-an','-sn','-dn','-map_metadata','-1','-map_chapters','-1','-c:v','libx264','-profile:v','high',
          '-pix_fmt','yuv420p','-movflags','+faststart','-r','24','-frames:v','1440']
    print('Encoding original engine takes',flush=True)
    run(*args,'-filter_complex_threads','4','-filter_complex',';'.join(graph),
        '-map','[movie]',*base,'-crf','16','-preset','fast','-threads','4','master.mp4',
        '-map','[upload]',*base,'-b:v','10800k','-maxrate','14800k','-bufsize','19200k','-preset','fast','-threads','5','release.mp4')
    os.replace('master.mp4',master)
    os.replace('release.mp4',upload)
def check(filename):
    q=subprocess.run([ff,'-hide_banner','-nostdin','-nostats','-threads','4','-i',filename,'-filter_threads','3','-vf','scale=480:270,blackdetect=d=0.21:pix_th=0.05,freezedetect=n=-50dB:d=0.4','-f','null','-'],stderr=subprocess.PIPE)
    log=q.stderr.decode('utf8','replace')
    Path(filename+'.log').write_text(log,encoding='utf8')
    assert not q.returncode and re.search(r'Stream #0:0[^\n]*Video: h264',log)
    assert not re.search('Audio:|Subtitle:|Data:|Stream #0:1|freeze_start|black_start',log)
    assert '1920x1080' in log and '24 fps' in log and '00:01:00.00' in log and re.search(r'frame=\s*1440',log)
    print(filename,Path(filename).stat().st_size,'bytes, video only, 1440 frames, no freezes',flush=True)
def proof():
    run('-threads','4','-i',upload,'-vf',r"select=eq(mod(n\,48)\,24),scale=352:198,tile=5x6",'-frames:v','1','-q:v','2','final-sheet.jpg')
    marks=[360,498,630,834,966,1152]
    expr='+'.join('eq(n\\,'+str(n+k)+')' for n in marks for k in (-7,-1,0,7))
    run('-threads','4','-i',upload,'-vf','select='+expr+',scale=320:180,tile=4x6','-frames:v','1','-q:v','2','cuts-sheet.jpg')
if '--check' not in sys.argv:build()
check(upload)
proof()
check(master)
