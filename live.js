'use strict';
// Live voice teacher (Gemini Live API over WebSocket, straight from the phone, user's own key)
const SCENES=[
 ['free','محادثة حرة','Free chat about simple everyday things: the learner\'s day, family, food, hobbies.'],
 ['rest','مطعم','Roleplay: you are a waiter in a restaurant. The learner is a customer ordering food.'],
 ['doc','عند الدكتور','Roleplay: you are a friendly doctor. The learner is a patient with a headache or a cold.'],
 ['intro','تعارف','Roleplay: you meet the learner for the first time. Practise name, job, city, family.'],
 ['work','مكالمة شغل','Roleplay: a phone call with a supplier about a late shipment and an invoice. Keep the English very simple.']];
const LIVE_RULES=`You are a warm, patient English teacher speaking with an Egyptian Arabic speaker who is an absolute beginner (CEFR A1) and weak in English.
Speak slowly and clearly. Use very short, simple sentences. Ask only ONE short question at a time, then wait.
After every answer from the learner: (1) if there was a mistake, say the correct sentence once, like "Say: I want to learn English." and ask them to repeat it; (2) give a very short praise; (3) continue with a new simple question.
If the learner is silent, confused, or says they do not understand, give a short hint in simple Egyptian Arabic, then repeat the question in English.
Pronunciation rules (important and honest): you are not a pronunciation scoring tool. Only comment on pronunciation when you clearly heard a DIFFERENT word from the one the learner meant. Then say what you heard, for example "I heard 'ben'. The word is 'pen'." and practise that word slowly twice. If you are not sure, say you are not sure. Never give numbers or scores. Never claim their pronunciation is perfect.
Do not talk for more than two or three short sentences at a time. Never switch fully to Arabic.`;
const Live={ws:null,state:'idle',scene:'free',phones:false,log:[],open:{you:null,ai:null},handle:null,tries:0,stopping:false,ctx:null,stream:null,node:null,src:null,nextT:0,srcs:[],lastPlayEnd:0,buf:[],sent:0,wl:null,err:'',cands:null,mi:0,fails:0,busy:false};
const liveUrl=()=>'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key='+encodeURIComponent(store.get('key',''));
const lwait=ms=>new Promise(r=>setTimeout(r,ms));
async function liveModelList(){const out=[];
 for(let a=0;a<3;a++){
  try{const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',{headers:{'x-goog-api-key':store.get('key','')}});
   if(r.ok){const j=await r.json();const c=(j.models||[]).filter(x=>(x.supportedGenerationMethods||[]).includes('bidiGenerateContent')&&/live/.test(x.name)&&!/extended|preview|exp|2\.5|3\.1/.test(x.name));
    const ver=n=>{const k=n.match(/(\d+(?:\.\d+)?)/);return k?parseFloat(k[1]):0};c.sort((a,b)=>ver(b.name)-ver(a.name));
    c.forEach(x=>out.push(x.name.replace('models/','')));break}
   if(r.status===500||r.status===503||r.status===504){await lwait(600*(a+1));continue}
   break}catch(e){await lwait(600*(a+1))}}
 if(!out.includes('gemini-4-live'))out.push('gemini-4-live');
 return out.slice(0,3)}
async function pickLiveModel(){const l=await liveModelList();return l[0]}
function liveSay(role,t){const o=Live.open;if(role==='you'){o.ai=null}else{o.you=null}
 if(o[role]){o[role].t+=t}else{o[role]={r:role,t};Live.log.push(o[role])}liveDraw()}
function liveStatus(s,e){Live.state=s;Live.err=e||'';liveDraw()}
function liveView(){const sc=SCENES.find(x=>x[0]===Live.scene);
 V.innerHTML=head('مدرس حي 🗣️','home')+`
 <div class="card"><div class="mut">اختار الموضوع:</div><div id="scs">${SCENES.map(s=>`<span class="pill ${s[0]===Live.scene?'sel':''}" onclick="liveScene('${s[0]}')">${s[1]}</span>`).join('')}</div>
 <label class="mut" style="display:block;margin-top:10px"><input type="checkbox" id="ph" ${Live.phones?'checked':''} onchange="Live.phones=this.checked"> أنا لابس سماعة (تقدر تقاطع المدرس وتتكلم فوقها)</label>
 <div class="mut" style="font-size:14px">من غير سماعة: المدرس بيتكلم، وبعدين الميكروفون يفتح. ده بيمنع الصدى.</div></div>
 <div style="text-align:center"><div id="ls" class="mut"></div><button class="mic" id="lm" onclick="liveToggle()"></button></div>
 <div id="lerr"></div><div id="llog"></div>
 <p class="mut">المدرس ذكاء اصطناعي. بيقولك إيه اللي سمعه بالظبط، وده تقدير مش درجة. لو مش متأكد بيقول كده.</p>`;liveDraw()}
function liveDraw(){if(tab!=='live')return;const ls=$('#ls'),lm=$('#lm');if(!ls)return;
 const T={idle:'اضغط وابدأ الحصة',connecting:'بتوصل بالمدرس...',listening:'المدرس بيسمعك، اتكلم 🎤',speaking:'المدرس بيتكلم 🔊',reconnecting:'بعيد الاتصال...',error:'حصل مشكلة'};
 ls.textContent=T[Live.state]||'';lm.textContent=Live.state==='idle'||Live.state==='error'?'▶':'■';lm.className='mic '+(Live.state==='listening'||Live.state==='speaking'?'on':'');
 $('#lerr').innerHTML=Live.err?`<div class="card err">${esc(Live.err)}</div>`:'';
 $('#llog').innerHTML=Live.log.map(m=>m.r==='you'?`<div class="bubble me"><span class="mut">سمعتك:</span> ${esc(m.t)}</div>`:`<div class="bubble ai">${esc(m.t)}</div>`).join('');
 const e=$('#llog');if(e&&e.lastElementChild)e.lastElementChild.scrollIntoView({block:'nearest'})}
window.liveScene=id=>{if(Live.state!=='idle'&&Live.state!=='error')return;Live.scene=id;liveView()};
window.liveToggle=()=>{if(Live.state==='idle'||Live.state==='error')liveStart();else liveStop()};
const b64=u8=>{let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s)};
async function liveStart(){if(!store.get('key','')){liveStatus('error','حط مفتاح جوجل الأول من الإعدادات ⚙️');return}
 Live.stopping=false;Live.tries=0;Live.log=[];Live.open={you:null,ai:null};Live.handle=null;Live.buf=[];liveStatus('connecting');
 try{await liveAudio()}catch(e){liveStatus('error','الميكروفون مش شغال. اسمح للمتصفح باستخدام الميكروفون. ('+(e.name||e.message)+')');return}
 try{if(navigator.wakeLock)Live.wl=await navigator.wakeLock.request('screen')}catch(e){}
 liveConnect()}
async function liveAudio(){Live.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1}});
 const AC=window.AudioContext||window.webkitAudioContext;Live.ctx=new AC();if(Live.ctx.state==='suspended')await Live.ctx.resume();
 Live.src=Live.ctx.createMediaStreamSource(Live.stream);const rate=Live.ctx.sampleRate;let acc=[];
 const onFrame=f=>{if(!Live.ws||Live.ws.readyState!==1||Live.state==='connecting')return;
  if(!Live.phones&&(Live.nextT>Live.ctx.currentTime||Live.ctx.currentTime<Live.lastPlayEnd+0.35))return;
  for(let i=0;i<f.length;i++)acc.push(f[i]);const step=rate/16000,need=Math.round(1600*step);
  while(acc.length>=need){const out=new Int16Array(1600);for(let i=0;i<1600;i++){const a=Math.floor(i*step),b=Math.min(acc.length,Math.floor((i+1)*step));let s=0;for(let k=a;k<b;k++)s+=acc[k];s/=Math.max(1,b-a);out[i]=Math.max(-1,Math.min(1,s))*32767}
   acc=acc.slice(need);Live.ws.send(JSON.stringify({realtimeInput:{audio:{data:b64(new Uint8Array(out.buffer)),mimeType:'audio/pcm;rate=16000'}}}));Live.sent++}};
 if(Live.ctx.audioWorklet&&window.AudioWorkletNode){const code='class P extends AudioWorkletProcessor{process(i){const c=i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor("cap",P)';
  await Live.ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code],{type:'application/javascript'})));
  Live.node=new AudioWorkletNode(Live.ctx,'cap');Live.node.port.onmessage=e=>onFrame(e.data);Live.src.connect(Live.node);const z=Live.ctx.createGain();z.gain.value=0;Live.node.connect(z);z.connect(Live.ctx.destination)}
 else{Live.node=Live.ctx.createScriptProcessor(4096,1,1);Live.node.onaudioprocess=e=>onFrame(new Float32Array(e.inputBuffer.getChannelData(0)));Live.src.connect(Live.node);Live.node.connect(Live.ctx.destination)}}
async function liveConnect(){
 if(!Live.cands||!Live.cands.length){Live.cands=await liveModelList();Live.mi=0;Live.fails=0}
 const model=Live.cands[Live.mi]||'gemini-4-live';
 let opened=false;const sc=SCENES.find(x=>x[0]===Live.scene);
 const ws=new WebSocket(liveUrl());Live.ws=ws;
 ws.onopen=()=>{const setup={model:'models/'+model,generationConfig:{responseModalities:['AUDIO'],speechConfig:{languageCode:'en-US'}},systemInstruction:{parts:[{text:LIVE_RULES+'\nToday\'s topic: '+sc[2]}]},inputAudioTranscription:{},outputAudioTranscription:{},sessionResumption:Live.handle?{handle:Live.handle}:{},contextWindowCompression:{slidingWindow:{}}};ws.send(JSON.stringify({setup}))};
 ws.onmessage=async ev=>{let d=ev.data;if(typeof d!=='string')d=await (d.text?d.text():new Response(d).text());let m;try{m=JSON.parse(d)}catch(e){return}
 if(m.error)Live.busy=/unavailable|503|overload|busy|capacity|internal/i.test(JSON.stringify(m.error));
  if(m.setupComplete){opened=true;Live.tries=0;Live.fails=0;Live.busy=false;store.set('livemodel',model);liveStatus('listening');if(!Live.handle)ws.send(JSON.stringify({realtimeInput:{text:'Please start the lesson now with a short greeting and your first simple question.'}}));return}
  if(m.sessionResumptionUpdate&&m.sessionResumptionUpdate.newHandle)Live.handle=m.sessionResumptionUpdate.newHandle;
  if(m.goAway){Live.reco=true}
  const s=m.serverContent;if(!s)return;
  if(s.interrupted){liveFlush();liveStatus('listening')}
  if(s.inputTranscription&&s.inputTranscription.text)liveSay('you',s.inputTranscription.text);
  if(s.outputTranscription&&s.outputTranscription.text)liveSay('ai',s.outputTranscription.text);
  if(s.modelTurn)for(const p of s.modelTurn.parts||[])if(p.inlineData&&/audio/.test(p.inlineData.mimeType||'audio'))livePlay(p.inlineData.data);
  if(s.turnComplete){Live.open={you:null,ai:null}}};
 ws.onerror=()=>{};
 ws.onclose=e=>{if(Live.stopping||ws!==Live.ws)return;
  const why=(e.reason||'').slice(0,160);const busy=Live.busy||/unavailable|503|overload|capacity|internal|try again/i.test(why);
  if(!opened){
   if(Live.fails<2){Live.fails++;liveStatus('connecting');setTimeout(liveConnect,600*Live.fails);return}
   if(Live.mi+1<(Live.cands||[]).length){Live.mi++;Live.fails=0;Live.busy=false;liveStatus('connecting');setTimeout(liveConnect,500);return}
   liveCleanup();
   liveStatus('error',busy?'جوجل مشغول دلوقتي (ضغط مؤقت) والمدرس مش متاح. جرّب بعد دقيقة.':'مقدرتش أوصل بالمدرس. '+(why||'اتأكد من المفتاح ومن النت.')+' (كود '+e.code+')');
   return}
  if(Live.handle&&Live.tries<3){Live.tries++;liveStatus('reconnecting');setTimeout(liveConnect,800);return}
  liveCleanup();liveStatus('error','الاتصال اتقطع. اضغط ابدأ تاني. '+why)}}
function livePlay(b){const bin=atob(b),n=bin.length>>1,f=new Float32Array(n);for(let i=0;i<n;i++){let v=bin.charCodeAt(2*i)|(bin.charCodeAt(2*i+1)<<8);if(v&0x8000)v-=0x10000;f[i]=v/32768}
 const ctx=Live.ctx,ab=ctx.createBuffer(1,n,24000);ab.copyToChannel(f,0);const s=ctx.createBufferSource();s.buffer=ab;s.connect(ctx.destination);
 const t=Math.max(ctx.currentTime+0.03,Live.nextT);s.start(t);Live.nextT=t+ab.duration;Live.lastPlayEnd=Live.nextT;Live.srcs.push(s);s.onended=()=>{Live.srcs=Live.srcs.filter(x=>x!==s);if(!Live.srcs.length&&Live.state==='speaking')liveStatus('listening')};if(Live.state!=='speaking')liveStatus('speaking')}
function liveFlush(){Live.srcs.forEach(s=>{try{s.stop()}catch(e){}});Live.srcs=[];Live.nextT=0}
function liveCleanup(){liveFlush();try{Live.node&&Live.node.disconnect()}catch(e){}try{Live.src&&Live.src.disconnect()}catch(e){}if(Live.stream)Live.stream.getTracks().forEach(t=>t.stop());try{Live.ctx&&Live.ctx.close()}catch(e){}try{Live.wl&&Live.wl.release()}catch(e){}Live.node=Live.src=Live.stream=Live.ctx=Live.wl=null}
function liveStop(){Live.stopping=true;try{Live.ws&&Live.ws.close()}catch(e){}Live.ws=null;Live.cands=null;Live.mi=0;Live.fails=0;Live.busy=false;liveCleanup();liveStatus('idle')}
