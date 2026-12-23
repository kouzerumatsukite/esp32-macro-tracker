#!/usr/bin/env python3
"""Compile the supplied Dn-FamiTracker song into editable PWM macro combinations.

This is a musical conversion, not a chip emulator. Linear pitch steps are converted
from 32 units/semitone to 4; instrument envelopes and target slides run at 60 Hz.
The source's macro indices and row positions are retained through the order table.
"""
import copy, json, math
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
src = json.loads((ROOT/'sources/Plainland_psg3.json').read_text())
song=src['songs'][0]
sequences={(s['chip'],s['macro_id'],s['index']):s for s in src['sequences']}
instruments={i['index']:i for i in src['instruments']}
tracks=[t for t in song['tracks'] if t['patterns']]
assert len(tracks)==4 and src['global']['linear_pitch'] and src['global']['machine']=='ntsc'
# FamiTracker C-0 is note 0; our byte 0 is C-1.
# The author requested Plainland playback one octave higher.
TRANSPOSE_SEMITONES = 12
def quantize(period): return math.floor((period-12*32)/8 + .5) + TRANSPOSE_SEMITONES*4
def byte(n): return n%256
def duty_byte(chip,n):
    return round(255*((n+1)/16 if chip=='VRC6' else [1/8,1/4,1/2,3/4][n%4]))

class Channel:
    def __init__(self,chip):
        self.chip=chip;self.inst=0;self.gate=False;self.note=0;self.period=0
        self.base=0;self.duty=0;self.default_duty=0;self.mvol=15;self.vol=15
        self.pos={};self.effect='';self.param=0;self.target=None
        self.arp_phase=0;self.vibrato=0;self.vib_phase=0;self.abs_pitch=False
    def reset_instrument(self):
        self.pos={f['macro_id']:0 for f in instruments[self.inst]['sequence_flags']}
        self.mvol=15;self.abs_pitch=False
    def row(self,event):
        kind=event['kind'];note=kind=='note'
        if note:
            if self.effect in ('Q','R'): self.effect='';self.target=None
            self.note=event['value'];self.period=32*self.note;self.base=quantize(self.period)
            self.gate=True;self.duty=self.default_duty
            if 'inst_index' in event:self.inst=event['inst_index']
            self.reset_instrument()
        if kind=='halt':self.gate=False
        if 'volume' in event:self.vol=event['volume']
        for e in sorted(event.get('effects',[]),key=lambda e:e['column']):
            name,p=e['name'],e['param']
            if name in ('Q','R'):
                self.effect=name;self.param=p
                self.note=max(0,min(95,self.note+ (1 if name=='Q' else -1)*(p&15)))
                self.target=32*self.note
            elif name=='0':
                self.effect='0' if p else '';self.param=p
                if not p:self.period=self.note*32
            elif name=='V':
                self.default_duty=self.duty=p
            elif name=='4':
                self.vibrato=p
                if not p:self.vib_phase=0
            else:raise ValueError(f'Unsupported effect {name}')
    def seq(self,which):
        flag=next((f for f in instruments[self.inst]['sequence_flags'] if f['macro_id']==which),None)
        if not flag:return None
        return sequences[(instruments[self.inst]['chip'],which,flag['seq_index'])]
    def sample(self):
        # Targeted note slides use odd-numbered speed increments in the
        # source's 32-units-per-semitone linear pitch representation.
        if self.effect in ('Q','R') and self.target is not None:
            delta=self.target-self.period
            speed=2*(self.param>>4)+1
            self.period+=max(-speed,min(speed,delta))
            if self.period==self.target:self.target=None;self.effect=''
        elif self.effect=='0' and self.param:
            self.period=32*(self.note+[0,self.param>>4,self.param&15][self.arp_phase])
            self.arp_phase=(self.arp_phase+1)%3
        if self.gate:
            for which in sorted(self.pos):
                seq=self.seq(which);i=self.pos[which];items=seq['items']
                if i==-1:continue
                if i==len(items):
                    if which==1 and seq['setting_id']==1:
                        self.period=32*self.note;self.abs_pitch=False
                    self.pos[which]=-1;continue
                value=items[i]
                if which==0:self.mvol=value
                elif which==1:
                    if seq['setting_id']==0:
                        self.period=32*(self.note+value);self.abs_pitch=False
                    elif seq['setting_id']==1:
                        self.period=32*value;self.abs_pitch=True
                    elif seq['setting_id']==2:
                        self.note+=value;self.period=32*self.note;self.abs_pitch=False
                elif which==2:
                    if seq['setting_id']==0:self.period+=value
                    else:self.period=32*self.note+value
                elif which==3:self.period+=16*value
                elif which==4:
                    self.duty=[1,3,7,3][value%4] if self.chip=='VRC6' else value
                self.pos[which]=seq.get('loop',i+1) if i+1==len(items) else i+1
        # No 4xx rows in Plainland itself; instrument pitch envelopes are
        # preserved. Approximate effect vibrato for optional source inputs.
        vib=0
        if self.vibrato>>4:
            self.vib_phase=(self.vib_phase+(self.vibrato>>4))%64
            vib=round(math.sin(self.vib_phase*math.tau/64)*(self.vibrato&15))
        pitch=quantize(self.period+vib)
        return (byte(pitch),duty_byte(self.chip,self.duty) if self.gate else 0,round(255*self.mvol/15),not self.abs_pitch)
    def key(self):
        return (self.gate,self.inst,self.note,self.period,self.duty,self.mvol,tuple(sorted(self.pos.items())),
                self.effect,self.param,self.target,self.arp_phase,self.vibrato,self.vib_phase,self.abs_pitch)

macros=[]; ids={}; names=Counter()
def register(samples,loopstart,name):
    # Reduce a recurring tail to the shortest repeating output cycle,
    # and move its start backward across any equivalent prefix samples.
    tail=samples[loopstart:]
    for n in range(1,len(tail)+1):
        if len(tail)%n==0 and all(tail[i]==tail[i%n] for i in range(len(tail))):
            while loopstart>0 and samples[loopstart-1]==samples[loopstart-1+n]:loopstart-=1
            samples=samples[:loopstart+n];break
    key=(loopstart,tuple(samples))
    if key in ids:return ids[key]
    names[name]+=1
    label=name+(f' #{names[name]}' if names[name]>1 else '')
    i=len(macros);ids[key]=i;macros.append({'name':label,'loopstart':loopstart,'steps':samples})
    return i
mute=register([(0,0,255,True)],0,'Mute / halt')

def compile_macro(channel,base,event):
    state=copy.deepcopy(channel)
    seen={}; samples=[]
    for k in range(257):
        key=state.key()
        if key in seen:
            start=seen[key];break
        if k==256:raise ValueError(f'Nonperiodic macro exceeds 256 steps: {channel.inst} {event}')
        seen[key]=k
        pitch,duty,volume,relative=state.sample()
        samples.append((byte(pitch-base) if relative else pitch,duty,volume,relative))
    tags=[f"{e['name']}{e['param']:02X}" for e in event.get('effects',[])]
    if not tags and channel.effect=='0' and channel.param:tags=[f"0{channel.param:02X}"]
    name=instruments[channel.inst]['name'] + (' · '+'+'.join(tags) if tags else '')
    return register(samples,start,name)

patterns=[]
channels=[Channel(t['chip']) for t in tracks]
debt=0
stats=Counter()
source_events=Counter()
for f in range(song['frames']):
    out={'name':f"Frame {f:02X}",'rows':[[None]*4 for _ in range(song['rows'])]}
    maps=[]
    for t in tracks:
        p=next(p for p in t['patterns'] if p['index']==t['frame_list'][f])
        maps.append({r['row']:r['note'] for r in p['notes']})
    for row in range(song['rows']):
        frames=max(1,math.ceil((song['speed']*150-debt)/song['tempo']))
        debt+=frames*song['tempo']-song['speed']*150
        for v,(ch,events) in enumerate(zip(channels,maps)):
            event=events.get(row)
            if event:
                kind=event['kind'];source_events[kind]+=1
                ch.row(event)
                if kind=='halt':
                    cell={'base':byte(ch.base),'macro':mute}
                elif kind=='note' or (ch.gate and event.get('effects')):
                    # Effect-only rows are compiled from the live instrument
                    # state, preserving ongoing pitch/duty envelope phase.
                    base=byte(ch.base)
                    cell={'base':base,'macro':compile_macro(ch,base,event)}
                else:cell=None
                if 'volume' in event:
                    if cell is None:cell={'base':None,'macro':None}
                    cell['volume']=event['volume'];stats['inline volume']+=1
                out['rows'][row][v]=cell
                if cell:stats['sequence events']+=1
                for e in event.get('effects',[]):stats['effect '+e['name']]+=1
            for _ in range(frames):ch.sample()
    patterns.append(out)
assert len(macros)<=256
data={'name':src['metadata']['title'],'artist':src['metadata']['artist'],'tempo':song['tempo'],'speed':song['speed'],'patterns':patterns,'macros':macros}
# Keep the generated preset compact: expand fixed 256-step arrays on creation.
target=ROOT/'dist/plainland-data.mjs'
target.write_text('// Generated by tools/convert-plainland.py from the author-supplied module.\nexport const plainlandData = '+json.dumps(data,separators=(',',':'),ensure_ascii=False)+';\n')
print('Source:',dict(source_events),'Converted:',dict(stats),'Macros:',len(macros),'Largest:',max(len(m['steps']) for m in macros))
print('Patterns:',len(patterns),'rows each:',song['rows'],'voices:',len(tracks),'Artist:',data['artist'])
