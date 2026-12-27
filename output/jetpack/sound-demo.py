"""Mix a stereo field/flight recording against the existing 432-frame controls capture."""
from pathlib import Path
import subprocess
import sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, resample
from imageio_ffmpeg import get_ffmpeg_exe

here = Path(__file__).resolve().parent
root = here.parents[1]
ff = get_ffmpeg_exe()
master = root / "云游鼋头渚-实机操作演示-音效版.mp4"
site = root / "public" / "demo"
site.mkdir(exist_ok=True)
source = here / "云游鼋头渚-v7操作演示.mp4"
sr, raw = wavfile.read(sys.argv[1])
assert raw.dtype == np.int16 and raw.shape == (18 * sr, 2)
out = here / "sfx"
out.mkdir(exist_ok=True)
raw = sosfilt(butter(2, 35, 'highpass', fs=sr, output='sos'), raw.astype(float) / 32768, axis=0)
x = np.arange(len(raw)) / sr
# Sync the mechanical latch with the flight button on frame 81.
clock = np.interp(x, [0,2.95,3.375,4.78,6.42,9.125,13.08,15.62,18],
                     [0,2.95,3.52,4.78,6.42,9.125,13.08,15.76,18])
track = np.stack([np.interp(clock,x,ch) for ch in raw.T],axis=1)
# The quiet lakeshore and the wind after the second turn get their own gain.
db = np.interp(x,[0,2.9,3.35,3.82,4.7,5.12,5.9,6.4,8.8,9.15,9.58,10.5,
                  12.0,13.1,14.6,15.2,15.65,16.2,17.5,18],
                 [27,27,23,14,14.5,17,20,27,28,26,20.5,22,23,25,27,26,25,27,28,28])
mix = track * 10**(db[:,None]/20)

def cue(start,end,time,pitch,level,pan=0,fade=.004):
    """Reuse short details from the same recording, crossfaded at both ends."""
    take = raw[round(start*sr):round(end*sr)]
    take = resample(take,round(len(take)/pitch),axis=0)
    n = len(take)
    envelope = np.minimum(1, np.minimum(np.arange(n),np.arange(n)[::-1])/(fade*sr))
    take *= (np.sin(np.pi*.5*envelope)**2)[:,None]
    take *= 10**(level/20)/max(1e-7,np.abs(take).max())
    k = round(time*sr)
    mix[k:k+n] += take * np.array([1-pan,1+pan])

# The brief latch attacks mark effective button presses. Pan matches the HUD.
for f,bias in [(9,-.25),(126,.25),(147,-.25),(219,-.25),(284,.25),(314,.25),(380,-.25)]:
    cue(3.508,3.547,f/24,1.42 if bias<0 else 1.76,-15 if f!=314 else -10,bias)
# Flight over the water, deceleration, touchdown, then walking on stone again.
cue(4.81,6.59,5.8,.68,-16,-.14,.33)
cue(4.82,6.59,12.75,.7,-16,.08,.36)
cue(.63,.82,15.595,.75,-8,.03)
for t,a,b,pitch,pan in [(16.03,1.17,1.37,.96,-.08),(16.55,2.265,2.47,1.09,.08),
                          (17.08,1.735,1.935,.98,-.08),(17.58,2.79,3.01,1.02,.08)]:
    cue(a,b,t,pitch,-7,pan)
mix *= np.clip(np.minimum(x/.19,(18-x)/.47),0,1)[:,None]
mix = .855*np.tanh(mix*1.39)
wavfile.write(out / 'mix.wav',sr,np.rint(mix*32767).astype(np.int16))
def encode(*args):
    subprocess.run([ff,'-v','error','-nostdin','-y',*map(str,args)],check=True)
encode('-i',source,'-i',out/'mix.wav','-map','0:v','-map','1:a','-map_metadata','-1',
       '-c:v','copy','-c:a','aac','-b:a','224k','-ar','48000','-movflags','+faststart','-t','18',master)
encode('-i',master,'-map','0:v','-map','0:a','-c:v','libx264','-threads',6,'-preset','fast',
       '-crf','20','-maxrate','6100k','-bufsize','10000k','-pix_fmt','yuv420p','-c:a','copy',
       '-movflags','+faststart',site/'controls.mp4')
encode('-ss','4.95','-i',master,'-frames:v','1','-q:v','3',site/'poster.jpg')
print('master:',master.stat().st_size,'web:',(site/'controls.mp4').stat().st_size)
