import {readFileSync} from 'fs'; import {splitRecording,polish,encodeWav,decodeAudio} from '../docs/js/wav.js';
const dir=new URL('./cases/',import.meta.url); let ok=0,bad=0,refused=0,caught=0,missed=0;
for(const c of JSON.parse(readFileSync(new URL('meta.json',dir)))){
  const b=readFileSync(new URL(c.f+'.f32',dir)); const x=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)); const r=splitRecording(x,24000,c.letters);
  if(c.expect){ if(!r){refused++; console.log('refused',c.f,c.kind,c.n); continue}
    const good=r.every(([a,z],i)=>a<=c.truth[i][0]+2400&&z>=c.truth[i][1]-2400&&(i===0||a>=c.truth[i-1][1]-240)&&(i===c.n-1||z<=c.truth[i+1][0]+240)); good?ok++:(bad++,console.log('WRONG CUT',c.f,c.kind)); }
  else { r?(missed++,console.log('accepted a broken one',c.f,c.kind,c.n)):caught++ }
}
console.log({ok,bad,refused,caught,missed});
const y=new Float32Array(2400).map((_,i)=>Math.sin(i/9)*.3); const w=decodeAudio(new Uint8Array(encodeWav(y,24000))); console.log('wav roundtrip',w.sr,w.pcm.length,Math.max(...w.pcm.map((v,i)=>Math.abs(v-y[i])))<1e-4);
