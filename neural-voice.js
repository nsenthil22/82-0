import {speechDelivery} from './speech-delivery.js';
// Kokoro runs in a worker so generating speech cannot stall the court animation.
// Public model weights and library code are cached by the browser. No API key.
function neuralWorkerMain(){
  let model;
  async function load(){
    if(!model)model=(async()=>{
      self.postMessage({type:'status',message:'Downloading neural voices…'});
      const {KokoroTTS}=await import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js');
      let percent=-1;
      return KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{
        dtype:'q8',device:'wasm',progress_callback:event=>{
          if(event.status==='progress'&&event.file?.endsWith('.onnx')){
            const next=Math.floor(event.progress/5)*5;
            if(next!==percent){percent=next;self.postMessage({type:'status',message:`Downloading neural voices… ${next}%`});}
          }else if(event.status==='done'&&event.file?.endsWith('.onnx'))self.postMessage({type:'status',message:'Starting the speech engine…'});
        },
      });
    })();
    return model;
  }
  self.onmessage=async({data})=>{
    try{
      const tts=await load();
      if(data.type==='init'){self.postMessage({type:'ready'});return;}
      const audio=await tts.generate(data.text,{voice:data.voice,speed:data.speed});
      const samples=new Float32Array(audio.audio);
      self.postMessage({type:'audio',id:data.id,samples,rate:audio.sampling_rate},[samples.buffer]);
    }catch(error){self.postMessage({type:'error',id:data.id,message:error.message||'Neural voice could not load.'});}
  };
}

export class NeuralVoice {
  constructor(){
    this.available=typeof window!=='undefined'&&!!(window.AudioContext||window.webkitAudioContext)&&typeof Worker!=='undefined';
    this.state='idle';this.message='Neural voices · ready to preview';this.onchange=()=>{};
    this.worker=null;this.loading=null;this.context=null;this.source=null;
    this.cache=new Map();this.queue=[];this.current=null;this.nextId=0;
  }
  status(state,message){this.state=state;this.message=message;this.onchange();}
  unlock(){
    if(!this.available)return Promise.reject(new Error('This browser cannot run neural voices.'));
    this.context??=new (window.AudioContext||window.webkitAudioContext)();
    return this.context.resume();
  }
  init(){
    if(this.state==='ready')return Promise.resolve();
    if(this.loading)return this.loading;
    if(!this.available)return Promise.reject(new Error('This browser cannot run neural voices.'));
    this.status('loading','Downloading neural voices…');
    this.loading=new Promise((resolve,reject)=>{
      const url=URL.createObjectURL(new Blob([`(${neuralWorkerMain.toString()})()`],{type:'text/javascript'}));
      try{this.worker=new Worker(url,{type:'module'});}catch(error){URL.revokeObjectURL(url);reject(error);return;}
      URL.revokeObjectURL(url);
      const timeout=setTimeout(()=>this.fail(new Error('Voice download timed out. Check your connection and retry.')),180000);
      this.resolveLoad=()=>{clearTimeout(timeout);resolve();};
      this.rejectLoad=error=>{clearTimeout(timeout);reject(error);};
      this.worker.onerror=()=>this.fail(new Error('Neural voices could not start. Check your connection and retry.'));
      this.worker.onmessage=({data})=>{
        if(data.type==='status')this.status('loading',data.message);
        else if(data.type==='ready'){this.status('ready','Neural commentary ready');this.resolveLoad();this.pump();}
        else if(data.type==='error')this.fail(new Error('Neural voices could not load. Check your connection and retry.'));
        else if(data.type==='audio'&&this.current?.id===data.id){
          const job=this.current;this.current=null;
          job.resolve({samples:data.samples,rate:data.rate});this.pump();
        }
      };
      this.worker.postMessage({type:'init'});
    }).catch(error=>{this.fail(error);throw error;});
    return this.loading;
  }
  fail(error){
    this.worker?.terminate();this.worker=null;
    this.rejectLoad?.(error);this.current?.reject(error);this.current=null;
    for(const job of this.queue)job.reject(error);
    this.queue=[];this.cache.clear();this.loading=null;this.status('error',error.message);
  }
  prepare(text,voice,speed=1,priority=false){
    const key=JSON.stringify([voice,speed,text]);
    if(this.cache.has(key)){
      const waiting=this.queue.findIndex(j=>j.key===key);
      if(priority&&waiting>0)this.queue.unshift(this.queue.splice(waiting,1)[0]);
      return this.cache.get(key);
    }
    let resolve,reject;
    const result=new Promise((yes,no)=>{resolve=yes;reject=no;});
    const job={id:++this.nextId,key,text,voice,speed,resolve,reject};
    this.cache.set(key,result);priority?this.queue.unshift(job):this.queue.push(job);
    // Keep a small window of audio; a full 48-minute broadcast isn't held in RAM.
    if(this.cache.size>48)for(const [old] of this.cache){if(!this.queue.some(j=>j.key===old)&&this.current?.key!==old){this.cache.delete(old);break;}}
    this.init().then(()=>this.pump()).catch(()=>{});
    return result;
  }
  pump(){
    if(this.state!=='ready'||this.current||!this.queue.length)return;
    this.current=this.queue.shift();const {id,text,voice,speed}=this.current;
    this.worker.postMessage({type:'generate',id,text,voice,speed});
  }
  clearQueue(){
    for(const job of this.queue){job.resolve(null);this.cache.delete(job.key);}
    this.queue=[];
  }
  play(clip,onend,energy='normal'){
    const buffer=this.context.createBuffer(1,clip.samples.length,clip.rate);
    buffer.copyToChannel(clip.samples,0);
    return this.playBuffer(buffer,onend,energy);
  }
  playBuffer(buffer,onend,energy='normal',performed=false){
    this.stop();
    const source=this.context.createBufferSource();source.buffer=buffer;
    const delivery=speechDelivery(energy),now=this.context.currentTime,duration=buffer.duration;
    // Let anticipation rise and reactions land, instead of using one flat
    // pitch and loudness for both a routine inbound and a go-ahead three.
    (performed?[0,0]:delivery.pitch).forEach((cents,i,contour)=>{
      const at=now+duration*(i/(contour.length-1))*.92;
      if(i===0)source.detune.setValueAtTime(cents,at);
      else source.detune.linearRampToValueAtTime(cents,at);
    });
    const highpass=this.context.createBiquadFilter();highpass.type='highpass';highpass.frequency.value=85;
    const presence=this.context.createBiquadFilter();presence.type='peaking';presence.frequency.value=2800;presence.Q.value=.7;presence.gain.value=delivery.presence;
    const gain=this.context.createGain();
    gain.gain.setValueAtTime(delivery.gain*.93,now);
    gain.gain.linearRampToValueAtTime(delivery.gain,now+Math.min(.32,duration*.2));
    gain.gain.setValueAtTime(delivery.gain,now+duration*.67);
    gain.gain.linearRampToValueAtTime(delivery.gain*.94,now+duration*.95);
    const compressor=this.context.createDynamicsCompressor();
    compressor.threshold.value=-20;compressor.knee.value=16;compressor.ratio.value=3;
    compressor.attack.value=.004;compressor.release.value=.15;
    source.connect(highpass);highpass.connect(presence);presence.connect(gain);gain.connect(compressor);compressor.connect(this.context.destination);
    this.source=source;
    source.onended=()=>{source.disconnect();highpass.disconnect();presence.disconnect();gain.disconnect();compressor.disconnect();if(this.source===source){this.source=null;onend?.();}};
    source.start();return source;
  }
  async decodePreview(base64){
    const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    return this.context.decodeAudioData(bytes.buffer);
  }
  stop(){if(this.source){const source=this.source;this.source=null;source.stop();}}
}
