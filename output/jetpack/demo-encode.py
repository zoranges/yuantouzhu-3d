"""Encode the silent 18 second walkthrough from a real game session."""
from pathlib import Path
import subprocess, os, imageio_ffmpeg, re
os.chdir(Path(__file__).resolve().parent)
ff=imageio_ffmpeg.get_ffmpeg_exe()
movie='云游鼋头渚-v7操作演示.mp4'
assert all(Path(f'controls/frame-{i:04d}.jpg').is_file() for i in range(432))
subprocess.run([ff,'-loglevel','error','-nostdin','-y','-framerate','24','-i','controls/frame-%04d.jpg','-vf',
                'scale=in_range=full:out_range=tv,format=yuv420p,fade=in:0:8,fade=out:420:11,setsar=1',
                '-frames:v','432','-an','-sn','-dn','-map_metadata','-1','-c:v','libx264','-b:v','14800k','-maxrate','20400k','-bufsize','26000k','-preset','fast',
                '-threads','6','-pix_fmt','yuv420p','-movflags','+faststart',movie],check=True)
s=subprocess.run([ff,'-hide_banner','-nostdin','-nostats','-threads','4','-i',movie,'-vf',
                  'scale=480:270,blackdetect=d=0.2,freezedetect=n=-50dB:d=0.4','-f','null','-'],stderr=subprocess.PIPE,check=True)
log=s.stderr.decode('utf8','replace')
Path(movie+'.log').write_text(log,encoding='utf8')
assert not re.search('Audio:|Subtitle:|Data:|Stream #0:1|freeze_start|black_start',log)
assert '1920x1080' in log and '24 fps' in log and '00:00:18.00' in log and re.search(r'frame=\s*432',log)
print(movie,Path(movie).stat().st_size,'bytes, 432 frames, no audio, subtitles, blackouts or freezes')
