# Standalone interactive mathematical voice agent
import numpy as np, sounddevice as sd, soundfile as sf
from scipy import signal
import queue,time,argparse
from dataclasses import dataclass,field
from pathlib import Path
FS=22050; BLOCK=512; FRAME=1024; HOP=512; MAX_H=80
OUT=Path('output'); OUT.mkdir(exist_ok=True)
@dataclass
class Speaker:
 f0:float=145.; energy:float=.55; breath:float=.08; jitter:float=.004; shimmer:float=.03
 formants:dict=field(default_factory=lambda:{'a':(730,1090,2440),'e':(530,1840,2480),'ı':(390,1990,2550),'i':(270,2290,3010),'o':(570,840,2410),'ö':(500,1200,2500),'u':(300,870,2240),'ü':(300,1650,2300)})
@dataclass
class State:
 energy:float=.5; arousal:float=.5; attention:float=.5; turns:int=0
 memory:list=field(default_factory=list)
class Analyzer:
 def __init__(self): self.fs=FS
 def f0(self,x):
  x=np.asarray(x,float); x-=x.mean()
  if len(x)<64 or np.sqrt(np.mean(x*x))<.008:return 0.
  a=signal.fftconvolve(x,x[::-1],mode='full')[len(x)-1:]; lo=int(self.fs/450); hi=min(len(a)-1,int(self.fs/60))
  if hi<=lo:return 0.
  k=lo+np.argmax(a[lo:hi]); return float(self.fs/k) if a[k]>0 else 0.
 def frame(self,x):
  x=np.asarray(x,float)
  if not len(x):return 0.,0.,False
  rms=float(np.sqrt(np.mean((x-x.mean())**2)+1e-12)); f=self.f0(x); return f,rms,(rms>.008 and 60<=f<=450)
 def reference(self,path):
  x,sr=sf.read(path,dtype='float64'); x=x.mean(1) if x.ndim>1 else x
  if sr!=FS:x=signal.resample_poly(x,FS,sr)
  fs=[self.frame(x[i:i+FRAME])[0] for i in range(0,max(0,len(x)-FRAME),HOP) if self.frame(x[i:i+FRAME])[2]]
  sp=Speaker()
  if fs:sp.f0=float(np.median(fs));print(f'Reference F0: {sp.f0:.1f} Hz')
  return sp
class Synth:
 def __init__(self,speaker,state):self.s=speaker;self.st=state;self.rng=np.random.default_rng(7)
 def vowel(self,ch,dur):
  n=max(1,int(dur*FS)); t=np.arange(n)/FS; f0=self.s.f0*(1+.05*np.sin(np.pi*t/dur)-.04*t/dur);f0*=1+.1*(self.st.arousal-.5);phase=2*np.pi*np.cumsum(f0)/FS;y=np.zeros(n)
  for k in range(1,min(MAX_H,int(FS/(2*max(60,f0.mean()))))+1):y+=(1/(k**.92)/(1+.035*k))*np.sin(k*phase)
  y/=np.max(abs(y))+1e-12
  for F in self.s.formants.get(ch,self.s.formants['a']):
   bw=max(55,F*.08);r=np.exp(-np.pi*bw/FS);th=2*np.pi*F/FS;y=signal.lfilter([1],[1,-2*r*np.cos(th),r*r],y)
  y/=np.max(abs(y))+1e-12;return .42*self.s.energy*y*np.sin(np.linspace(0,np.pi,n))**.45
 def consonant(self,ch,dur):
  n=max(1,int(dur*FS));x=self.rng.normal(size=n)
  if ch in 'fsşhz':b,a=signal.butter(4,3500/(FS/2),btype='highpass');x=signal.lfilter(b,a,x)
  elif ch in 'mn':b,a=signal.butter(3,1200/(FS/2),btype='lowpass');x=signal.lfilter(b,a,x)
  else:b,a=signal.butter(3,2200/(FS/2),btype='highpass');x=signal.lfilter(b,a,x);x*=np.exp(-np.linspace(0,8,n))
  return .16*self.s.energy*x*np.sin(np.linspace(0,np.pi,n))**.7
 def synthesize(self,text):
  vowels=set('aeıioöuü');out=[]
  for c in text.lower():
   if c in vowels:out.append(self.vowel(c,.115))
   elif c=='ğ':out.append(np.zeros(int(.035*FS)))
   elif c in ' ,.!?':out.append(np.zeros(int(.065*FS)))
   elif c.isalpha():out.append(self.consonant(c,.065))
  if not out:return np.zeros(int(.1*FS),np.float32)
  y=np.concatenate(out);y=signal.lfilter([1,-1],[1,-.995],y);y=np.tanh(1.2*y);return(y/(np.max(abs(y))+1e-12)).astype(np.float32)
class Mic:
 def __init__(self):self.q=queue.Queue()
 def cb(self,indata,frames,timing,status):self.q.put(indata[:,0].copy())
 def listen(self):
  a=[];start=time.time();last=start
  with sd.InputStream(samplerate=FS,channels=1,blocksize=BLOCK,callback=self.cb):
   while True:
    x=self.q.get();a.append(x);now=time.time()
    if np.sqrt(np.mean(x*x)+1e-12)>.012:last=now
    if now-start>5 or(now-last>.75 and now-start>.35):break
  return np.concatenate(a) if a else np.zeros(1)
class Agent:
 def __init__(self,ref=None):self.an=Analyzer();self.s=self.an.reference(ref) if ref else Speaker();self.st=State();self.sy=Synth(self.s,self.st);self.mic=Mic()
 def speak(self,text):
  y=self.sy.synthesize(text);sf.write(OUT/f'response_{self.st.turns:04d}.wav',y,FS);sd.play(y,FS);sd.wait();f,r,v=self.an.frame(y)
  if v:self.s.f0=.975*self.s.f0+.025*f
  self.s.energy=.975*self.s.energy+.025*np.clip(r*8,.2,1);print('SELF:',f'{f:.1f}Hz',f'energy={r:.4f}')
 def run(self):
  self.speak('Merhaba.')
  while True:
   try:
    print('\n[DINLIYORUM]');x=self.mic.listen();f,r,v=self.an.frame(x);self.st.turns+=1;self.st.energy=.85*self.st.energy+.15*np.clip(r*12,0,1)
    if v:self.st.attention=min(1,self.st.attention+.1);self.st.arousal=min(1,self.st.arousal+.03)
    print(f'INPUT f0={f:.1f} rms={r:.4f} attention={self.st.attention:.2f}')
    if r>.006:self.speak('Seni dinliyorum.' if self.st.turns>1 else 'Merhaba.')
   except KeyboardInterrupt:break
if __name__=='__main__':
 ap=argparse.ArgumentParser();ap.add_argument('--reference');args=ap.parse_args();Agent(args.reference).run()
