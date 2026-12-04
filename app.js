'use strict';
const $=s=>document.querySelector(s);
const store={get(k,d){try{const v=localStorage.getItem('eng.'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem('eng.'+k,JSON.stringify(v))}catch(e){}}};
let P=store.get('progress',{xp:0,days:[],learned:{},quiz:{ok:0,all:0}});
function save(){store.set('progress',P)}
function addXp(n){P.xp+=n;const d=new Date().toISOString().slice(0,10);if(!P.days.includes(d))P.days.push(d);save()}
function streak(){let s=0,d=new Date();for(;;){const k=d.toISOString().slice(0,10);if(P.days.includes(k)){s++;d.setDate(d.getDate()-1)}else if(s===0){d.setDate(d.getDate()-1);if(!P.days.includes(d.toISOString().slice(0,10)))return 0}else return s}}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const allWords=()=>TOPICS.flatMap(t=>t.words.map(w=>({t:t.id,en:w[0],ar:w[1],ex:w[2],exar:w[3]})));
// ---- speech out
let voice=null;
function pickVoice(){const vs=speechSynthesis.getVoices();voice=vs.find(v=>/en[-_]US/i.test(v.lang))||vs.find(v=>/^en/i.test(v.lang))||null}
if('speechSynthesis' in window){pickVoice();speechSynthesis.onvoiceschanged=pickVoice}
function say(t,rate){if(!('speechSynthesis' in window))return alert('الموبايل ده مفيهوش نطق صوتي');speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang='en-US';if(voice)u.voice=voice;u.rate=rate||0.85;speechSynthesis.speak(u)}
window.say=say;
// ---- speech in
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
function hear(onres,onend){if(!SR){alert('المتصفح ده مش بيدعم الميكروفون للكلام. استخدم Chrome على أندرويد.');onend&&onend();return null}
 const r=new SR();r.lang='en-US';r.interimResults=false;r.maxAlternatives=1;
 r.onresult=e=>onres(e.results[0][0].transcript);r.onerror=e=>{onend&&onend(e.error)};r.onend=()=>onend&&onend();try{r.start()}catch(e){}return r}
// ---- Gemini
const K=()=>store.get('key','');
async function modelList(){let l=store.get('models',[]);if(l.length)return l;
 const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',{headers:{'x-goog-api-key':K()}});
 if(!r.ok)throw new Error(await errText(r));const j=await r.json();
 const c=(j.models||[]).filter(x=>(x.supportedGenerationMethods||[]).includes('generateContent')&&/flash/.test(x.name)&&!/image|tts|live|audio|thinking|exp|8b|robotics|computer/.test(x.name));
 const ver=n=>{const m=n.match(/(\d+(?:\.\d+)?)/);return m?parseFloat(m[1]):0};
 const lite=n=>/lite/.test(n)?1:0;
 c.sort((a,b)=>ver(b.name)-ver(a.name)||lite(a.name)-lite(b.name));
 l=c.map(x=>x.name.replace('models/',''));if(!l.length)throw new Error('مفيش موديل مناسب لمفتاحك');
 store.set('models',l);return l}
async function pickModel(){const p=store.get('model','');if(p)return p;return (await modelList())[0]}
async function errText(r){let t='';try{const j=await r.json();t=j.error&&j.error.message||''}catch(e){}
 if(r.status===503||r.status===500||r.status===504)return 'جوجل مشغول دلوقتي (ضغط مؤقت). جرّب بعد دقيقة.';
 if(r.status===429)return 'وصلت للحد المجاني دلوقتي. جرّب بعد شوية أو بكرة.';
 if(r.status===400&&/API key/i.test(t))return 'المفتاح غلط. راجعه في الإعدادات.';
 if(r.status===403)return 'المفتاح مش مقبول (403). اعمل مفتاح جديد.';
 return 'خطأ '+r.status+' '+t.slice(0,120)}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function ai(system,user,json){
 if(!K())throw new Error('حط مفتاح جوجل الأول من الإعدادات ⚙️');
 const body={systemInstruction:{parts:[{text:system}]},contents:[].concat(user).map(u=>typeof u==='string'?{role:'user',parts:[{text:u}]}:u),generationConfig:{temperature:0.4}};
 if(json)body.generationConfig.responseMimeType='application/json';
 let list=await modelList();const pref=store.get('model','');if(pref&&list.includes(pref))list=[pref,...list.filter(x=>x!==pref)];
 let lastErr=null;
 for(const model of list.slice(0,4)){
  for(let attempt=0;attempt<3;attempt++){
   let r;try{r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':K()},body:JSON.stringify(body)})}catch(e){lastErr=new Error('مفيش نت أو الاتصال ضعيف');await sleep(1200*(attempt+1));continue}
   if(r.ok){const j=await r.json();const t=(((j.candidates||[])[0]||{}).content||{}).parts;if(!t){lastErr=new Error('الرد جه فاضي، جرّب تاني');break}
    const txt=t.map(p=>p.text||'').join('');store.set('model',model);if(!json)return txt;
    try{return JSON.parse(txt.replace(/^```json|```$/g,''))}catch(e){lastErr=new Error('الرد مش مفهوم، جرّب تاني');break}}
   lastErr=new Error(await errText(r));
   if(r.status===400||r.status===403)throw lastErr;
   if(r.status===404)break;
   if(r.status===429){break}
   await sleep(1500*(attempt+1));
  }}
 throw lastErr||new Error('حصل خطأ، جرّب تاني')}
const LEVEL='The learner is an Egyptian Arabic speaker, adult, absolute beginner (CEFR A1), weak in English. Explanations must be in simple Egyptian Arabic. Use very short, simple English. Teach general everyday English (family, food, shopping, travel, health, small talk); work English is only one part.';
// ---- views
const V=$('#app');let tab='home';
const NAV=[['home','🏠','الرئيسية'],['lessons','📚','دروس'],['listen','🎧','استماع'],['write','✍️','كتابة'],['speak','🎤','كلام'],['live','🗣️','مدرس حي']];
function nav(){$('#nav').innerHTML=NAV.map(n=>`<button class="${tab===n[0]?'on':''}" onclick="go('${n[0]}')"><b>${n[1]}</b>${n[2]}</button>`).join('')}
window.go=t=>{if(tab==='live'&&t!=='live'&&typeof liveStop==='function'&&Live.state!=='idle')liveStop();tab=t;speechSynthesis&&speechSynthesis.cancel();({home,lessons:lessonList,listen,write,speak,settings,live:liveView})[t]();nav();window.scrollTo(0,0)};
function head(t,back){return `<header>${back?`<button class="iconbtn" onclick="go('${back}')">➡️</button>`:''}<h1>${t}</h1><button class="iconbtn" onclick="go('settings')">⚙️</button></header>`}
function home(){const n=Object.keys(P.learned).length,tot=allWords().length;
 V.innerHTML=head('إنجليزي مع عمرو 🇬🇧')+`<div class="card"><div class="row"><div><b>${streak()}</b> 🔥<div class="mut">أيام ورا بعض</div></div><div><b>${P.xp}</b> ⭐<div class="mut">نقاط</div></div><div><b>${n}/${tot}</b> 📖<div class="mut">كلمات اتعلمتها</div></div></div><div class="bar" style="margin-top:10px"><i style="width:${n/tot*100}%"></i></div></div>
 <div class="tiles"><button class="tile" onclick="go('lessons')"><span>📚</span>دروس</button><button class="tile alt" onclick="go('listen')"><span>🎧</span>استماع</button><button class="tile alt2" onclick="go('write')"><span>✍️</span>كتابة وتصحيح</button><button class="tile alt3" onclick="go('speak')"><span>🎤</span>كلام</button></div><button class="tile" style="width:100%;margin-top:12px;background:#b23a48" onclick="go('live')"><span>🗣️</span>مدرس حي بالصوت</button>
 ${K()?'':'<div class="card err">لسه مفيش مفتاح جوجل. الدروس والاستماع شغالين من غيره، لكن التصحيح والمدرس محتاجينه. افتح ⚙️.</div>'}
 <p class="mut">ذاكر 15 دقيقة في اليوم. القليل كل يوم أحسن من الكتير مرة.</p>`}
// lessons
function lessonList(){V.innerHTML=head('الدروس','home')+TOPICS.map(t=>{const d=t.words.filter(w=>P.learned[w[0]]).length;return `<button class="opt" onclick="openTopic('${t.id}')"><span style="font-size:26px">${t.icon}</span> ${t.ar} <span class="pill">${d}/${t.words.length}</span></button>`}).join('')}
let cur={};
window.openTopic=id=>{cur={t:TOPICS.find(x=>x.id===id),i:0,show:false};card()};
function card(){const {t,i,show}=cur,w=t.words[i];
 V.innerHTML=head(t.icon+' '+t.ar,'lessons')+`<div class="mut">كلمة ${i+1} من ${t.words.length}</div><div class="card" style="text-align:center"><div class="en">${esc(w[0])}</div>
 <button class="btn sec" onclick="say(${JSON.stringify(w[0]).replace(/"/g,'&quot;')})">🔊 اسمع الكلمة</button><button class="btn sec" onclick="say(${JSON.stringify(w[0]).replace(/"/g,'&quot;')},0.5)">🐢 ببطء</button>
 ${show?`<div class="ar"><b>${esc(w[1])}</b></div><hr><div class="en s">${esc(w[2])}</div><div class="ar mut">${esc(w[3])}</div><button class="btn sec" onclick="say(${JSON.stringify(w[2]).replace(/"/g,'&quot;')})">🔊 اسمع الجملة</button>`:`<button class="btn" onclick="cur.show=true;card()">اعرف المعنى</button>`}</div>
 ${show?`<div class="row"><button class="btn bad" onclick="mark(false)">😕 لسه صعبة</button><button class="btn" onclick="mark(true)">✅ عرفتها</button></div>`:''}`}
window.mark=ok=>{const w=cur.t.words[cur.i];if(ok){P.learned[w[0]]=1;addXp(2)}else{delete P.learned[w[0]];save()}
 if(cur.i<cur.t.words.length-1){cur.i++;cur.show=false;card()}else{quiz(cur.t.id)}}
// quiz for topic
let Q={};
function quiz(id){const t=TOPICS.find(x=>x.id===id);Q={t,items:shuffle(t.words).slice(0,5),i:0,ok:0};qq()}
function qq(){const {t,items,i}=Q;if(i>=items.length){addXp(Q.ok*3);V.innerHTML=head('النتيجة','lessons')+`<div class="card" style="text-align:center"><div style="font-size:50px">${Q.ok>=4?'🏆':'👍'}</div><div class="ar">جاوبت صح ${Q.ok} من ${items.length}</div></div><button class="btn" onclick="quiz('${t.id}')">اختبار تاني</button><button class="btn sec" onclick="go('lessons')">رجوع للدروس</button>`;return}
 const w=items[i],opts=shuffle([w,...shuffle(allWords().filter(x=>x.en!==w[0])).slice(0,3).map(x=>[x.en,x.ar])]);
 V.innerHTML=head('اختبار '+t.ar,'lessons')+`<div class="mut">سؤال ${i+1} من ${items.length} · معنى الكلمة دي إيه؟</div><div class="card" style="text-align:center"><div class="en">${esc(w[0])}</div></div>`+opts.map((o,k)=>`<button class="opt" data-a="${o[0]===w[0]?1:0}" onclick="qa(this)">${esc(o[1])}</button>`).join('')}
window.qa=b=>{const ok=b.dataset.a==='1';P.quiz.all++;if(ok){P.quiz.ok++;Q.ok++}b.classList.add(ok?'ok':'no');if(!ok)document.querySelectorAll('.opt[data-a="1"]').forEach(x=>x.classList.add('ok'));document.querySelectorAll('.opt').forEach(x=>x.onclick=null);save();setTimeout(()=>{Q.i++;qq()},1100)}
// listening
let L={};
function listen(){L={mode:L.mode||'pick'};lq()}
function lq(){const ws=allWords().filter(w=>w.ex),w=ws[Math.random()*ws.length|0];L.w=w;
 const opts=shuffle([w,...shuffle(ws.filter(x=>x.ex!==w.ex)).slice(0,2)]);L.opts=opts;
 V.innerHTML=head('استماع 🎧','home')+`<div class="row"><button class="btn ${L.mode==='pick'?'':'sec'}" onclick="L.mode='pick';lq()">اختار المعنى</button><button class="btn ${L.mode==='type'?'':'sec'}" onclick="L.mode='type';lq()">اكتب اللي سمعته</button></div>
 <div class="card" style="text-align:center"><button class="btn" onclick="say(L.w.ex)">🔊 اسمع الجملة</button><button class="btn sec" onclick="say(L.w.ex,0.5)">🐢 ببطء</button></div>`+
 (L.mode==='pick'?opts.map(o=>`<button class="opt" data-a="${o.ex===w.ex?1:0}" onclick="la(this)">${esc(o.exar)}</button>`).join(''):`<input type="text" id="ty" placeholder="Type what you hear" autocapitalize="off" autocomplete="off" spellcheck="false"><button class="btn" onclick="lt()">تحقق</button><div id="res"></div>`);
 setTimeout(()=>say(w.ex),300)}
window.la=b=>{const ok=b.dataset.a==='1';b.classList.add(ok?'ok':'no');document.querySelectorAll('.opt[data-a="1"]').forEach(x=>x.classList.add('ok'));document.querySelectorAll('.opt').forEach(x=>x.onclick=null);if(ok)addXp(2);setTimeout(lq,1500)}
const norm=s=>s.toLowerCase().replace(/[^a-z' ]/g,' ').split(/\s+/).filter(Boolean);
window.lt=()=>{const a=norm($('#ty').value),b=norm(L.w.ex);const hit=b.filter((x,i)=>a[i]===x).length;const ok=hit===b.length&&a.length===b.length;
 $('#res').innerHTML=`<div class="card ${ok?'':''}"><div>${ok?'✅ صح!':'❌ قريب، شوف الجملة:'}</div><div class="en s">${esc(L.w.ex)}</div><div class="ar mut">${esc(L.w.exar)}</div><button class="btn" onclick="lq()">الجملة اللي بعدها</button></div>`;if(ok)addXp(3)}
// writing
let W={i:0};
function write(){const p=WRITE_PROMPTS[W.i%WRITE_PROMPTS.length];
 V.innerHTML=head('كتابة وتصحيح ✍️','home')+`<div class="card"><div class="mut">الموضوع:</div><div class="ar"><b>${p[0]}</b></div><div class="en s mut">${p[1]}</div><button class="btn sec" onclick="W.i++;write()">موضوع تاني 🔄</button></div>
 <textarea id="wt" rows="4" placeholder="Write in English..." autocapitalize="sentences"></textarea><button class="btn" id="wb" onclick="wcheck()">صحّح لي</button><div id="wr"></div>`}
window.wcheck=async()=>{const t=$('#wt').value.trim();if(!t)return;const b=$('#wb');b.disabled=true;b.textContent='بصحح...';
 try{const r=await ai(LEVEL+' Correct the learner\'s English text. Return JSON only: {"corrected":string (natural, simple English),"score":number 0-10,"mistakes":[{"wrong":string,"right":string,"why_ar":string (one short Egyptian Arabic sentence)}],"tip_ar":string (one short encouraging tip in Egyptian Arabic),"meaning_ar":string (Arabic translation of the corrected text)}. Maximum 4 mistakes. If the text is not English, say so in tip_ar.',t,true);
  addXp(Math.max(2,Math.round(r.score||0)));
  $('#wr').innerHTML=`<div class="card"><div>⭐ ${r.score}/10</div><div class="mut">الصح:</div><div class="en s">${esc(r.corrected)}</div><button class="btn sec" onclick="say(${JSON.stringify(r.corrected).replace(/"/g,'&quot;')})">🔊 اسمعها</button><div class="ar mut">${esc(r.meaning_ar||'')}</div>${(r.mistakes||[]).map(m=>`<div class="fix"><span class="en s" style="font-size:17px">❌ ${esc(m.wrong)} ← ✅ ${esc(m.right)}</span><br>${esc(m.why_ar)}</div>`).join('')}<p>💡 ${esc(r.tip_ar||'')}</p></div>`}
 catch(e){$('#wr').innerHTML=`<div class="card err">${esc(e.message)}</div>`}b.disabled=false;b.textContent='صحّح لي'}
// speaking
let S={mode:'repeat',i:0,chat:[]};
function speak(){S.mode=S.mode||'repeat';sp()}
function sp(){V.innerHTML=head('كلام 🎤','home')+`<div class="row"><button class="btn ${S.mode==='repeat'?'':'sec'}" onclick="S.mode='repeat';sp()">ردد ورايا</button><button class="btn ${S.mode==='chat'?'':'sec'}" onclick="S.mode='chat';sp()">اتكلم مع المدرس</button></div><div id="sb"></div>`;S.mode==='repeat'?rep():chat()}
function rep(){const p=SPEAK_PROMPTS[S.i%SPEAK_PROMPTS.length];$('#sb').innerHTML=`<div class="card" style="text-align:center"><div class="en s" style="font-size:24px">${esc(p)}</div><button class="btn sec" onclick="say(${JSON.stringify(p).replace(/"/g,'&quot;')})">🔊 اسمع الأول</button><button class="mic" id="mic" onclick="startRep()">🎤</button><div class="mut">اضغط وقول الجملة</div></div><div id="sr"></div><button class="btn sec" onclick="S.i++;rep()">جملة تانية</button>`}
window.startRep=()=>{const p=SPEAK_PROMPTS[S.i%SPEAK_PROMPTS.length];const m=$('#mic');m.classList.add('on');
 let heard='';hear(t=>{heard=t},err=>{m.classList.remove('on');if(err&&err!=='no-speech'&&err!=='aborted'){$('#sr').innerHTML=`<div class="card err">الميكروفون مش شغال (${esc(err)}). اسمح للمتصفح يستخدم الميكروفون.</div>`;return}
  if(!heard){$('#sr').innerHTML='<div class="card">ماسمعتش حاجة، جرّب تاني.</div>';return}
  const a=norm(heard),b=norm(p),hit=b.filter(x=>a.includes(x));const miss=b.filter(x=>!a.includes(x));const pct=Math.round(hit.length/b.length*100);addXp(pct>=80?3:1);
  $('#sr').innerHTML=`<div class="card"><div class="mut">انا سمعت:</div><div class="en s">${esc(heard)}</div><div style="font-size:30px">${pct>=80?'🌟':pct>=50?'👍':'💪'} ${pct}%</div>${miss.length?`<div class="ar">كلمات محتاجة تتمرن: ${miss.map(x=>`<span class="pill" onclick="say('${x}',0.5)">🔊 ${esc(x)}</span>`).join('')}</div>`:'<div class="ar">ممتاز! نطقك واضح.</div>'}<p class="mut">ملحوظة: ده تقدير من تعرّف الصوت، مش مدرس حقيقي.</p></div>`})}
function chat(){const sb=$('#sb');sb.innerHTML=`<div id="msgs">${S.chat.map(bub).join('')||'<div class="card ar">اكتب أو اتكلم بالإنجليزي البسيط. المدرس هيرد ويصحح لك بالعربي.<br><span class="mut">جرّب: Hello! I want to learn English.</span></div>'}</div><textarea id="ci" rows="2" placeholder="Type in English..."></textarea><div class="row"><button class="btn" onclick="csend()">إرسال</button><button class="btn sec" id="cmic" onclick="cmic()">🎤 اتكلم</button></div><button class="btn sec" onclick="S.chat=[];chat()">محادثة جديدة</button>`}
const bub=m=>m.r==='me'?`<div class="bubble me">${esc(m.t)}</div>`:`<div class="bubble ai">${esc(m.en)} <a href="#" onclick="say(${JSON.stringify(m.en).replace(/"/g,'&quot;')});return false">🔊</a><div class="arx">${esc(m.ar||'')}${m.fix&&m.fix.right?`<div class="fix">✅ <span class="en s" style="font-size:17px">${esc(m.fix.right)}</span><br>${esc(m.fix.why_ar||'')}</div>`:''}</div></div>`;
window.cmic=()=>{const b=$('#cmic');b.textContent='🎤 بسمعك...';hear(t=>{$('#ci').value=t},()=>{b.textContent='🎤 اتكلم'})};
window.csend=async()=>{const t=$('#ci').value.trim();if(!t)return;S.chat.push({r:'me',t});$('#ci').value='';chat();
 try{const hist=S.chat.slice(-12).map(m=>m.r==='me'?{role:'user',parts:[{text:m.t}]}:{role:'model',parts:[{text:JSON.stringify({en:m.en,ar:m.ar,fix:m.fix})}]});
  const r=await ai(LEVEL+' You are a friendly English teacher in a chat. Reply as JSON only: {"en":string (1-2 very short simple English sentences continuing the chat and ending with a simple question),"ar":string (Arabic meaning of your reply),"fix":object or null (if the learner\'s last message had a mistake: {"right":the corrected English sentence,"why_ar":one short Egyptian Arabic reason}; otherwise null)}.',hist,true);
  S.chat.push({r:'ai',en:r.en,ar:r.ar,fix:r.fix});addXp(2);chat();say(r.en)}
 catch(e){S.chat.push({r:'ai',en:'...',ar:'⚠️ '+e.message});chat()}window.scrollTo(0,document.body.scrollHeight)}
// settings
function settings(){V.innerHTML=head('الإعدادات ⚙️','home')+`<div class="card"><b>مفتاح جوجل (Gemini)</b><p class="mut">المفتاح بيتحفظ على موبايلك بس. مش بيتبعت لحد غير جوجل. التصحيح والمدرس بيشتغلوا بيه.</p><input type="password" id="k" placeholder="الصق المفتاح هنا" value="${esc(K())}" autocomplete="off"><button class="btn" onclick="ksave()">حفظ واختبار</button><div id="kr"></div>
 <details><summary class="mut">إزاي أجيب المفتاح (مجاني)</summary><ol class="ar"><li>افتح aistudio.google.com بحساب جوجل.</li><li>اضغط Get API key ثم Create API key.</li><li>انسخ المفتاح والصقه هنا.</li></ol></details></div>
 <div class="card"><b>موديل الذكاء</b><div class="mut" id="mn">${esc(store.get('model','') ||'بيتحدد تلقائي')}</div><button class="btn sec" onclick="store.set('model','');store.set('models',[]);settings()">اختار تلقائي تاني</button></div>
 <div class="card"><button class="btn bad" onclick="if(confirm('تمسح كل تقدمك؟')){localStorage.clear();P={xp:0,days:[],learned:{},quiz:{ok:0,all:0}};go('home')}">مسح التقدم والمفتاح</button></div>`}
window.store=store;
window.ksave=async()=>{const k=$('#k').value.trim();store.set('key',k);store.set('model','');store.set('models',[]);const r=$('#kr');r.textContent='بجرب...';
 try{const t=await ai('Reply with JSON only.','Say {"ok":true}',true);r.innerHTML='<p style="color:var(--ok)">✅ شغال! الموديل: '+esc(store.get('model',''))+'</p>'}catch(e){r.innerHTML=`<p class="err">${esc(e.message)}</p>`}}
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
go('home');
