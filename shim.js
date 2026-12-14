/* Eco: login próprio e recursos do aparelho (voz, microfone, IA, dados) */
(function(){
const SB_URL='https://pvhoumlovxjlqvmchobv.supabase.co',SB_KEY='sb_publishable_qvaNLaOJjn3i43dnzww43Q_ape3VFsV';
const sb=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
window.ecoSB=sb;let user=null;
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* voz: síntese do próprio aparelho, sotaque americano */
function voice(){const vs=speechSynthesis.getVoices();return vs.find(v=>/en[-_]US/i.test(v.lang)&&/google|samantha|natural|enhanced|premium/i.test(v.name))||vs.find(v=>/en[-_]US/i.test(v.lang))||vs.find(v=>/^en/i.test(v.lang))}
try{speechSynthesis.getVoices();speechSynthesis.onvoiceschanged=()=>{}}catch(e){}
const tts=window.speechSynthesis?{speak(text,o){o=o||{};return new Promise((ok,no)=>{try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(String(text));u.lang='en-US';const v=voice();if(v)u.voice=v;u.rate=(o.rate||1)*.95;let done=false;const f=()=>{if(!done){done=true;ok()}};u.onend=f;u.onerror=e=>{if(!done){done=true;e&&e.error==='interrupted'?no({code:'viewer_stopped'}):ok()}};setTimeout(f,2000+String(text).length*130);speechSynthesis.speak(u)}catch(e){ok()}})},stop(){try{speechSynthesis.cancel()}catch(e){}}}:null;

/* microfone: reconhecimento de voz do navegador em inglês americano */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
function mkDictation(){if(!SR)return null;let rec=null,cb={p:()=>{},f:()=>{},s:()=>{}},stopRes=null;
 return{onPartial(f){cb.p=f},onFinal(f){cb.f=f},onState(f){cb.s=f},
 start(){return new Promise((ok,no)=>{try{rec=new SR();rec.lang='en-US';rec.interimResults=true;rec.continuous=true;
  rec.onresult=e=>{let part='';for(let i=e.resultIndex;i<e.results.length;i++){const r=e.results[i];if(r.isFinal)cb.f({text:r[0].transcript.trim()});else part+=r[0].transcript}cb.p({text:part.trim()})};
  rec.onstart=()=>{cb.s({state:'listening'});ok()};
  rec.onerror=e=>{if(e.error==='not-allowed'||e.error==='service-not-allowed')no({code:'not_granted'})};
  rec.onend=()=>{cb.p({text:''});cb.s({state:'idle',reason:'stopped'});if(stopRes){stopRes();stopRes=null}};
  rec.start()}catch(e){no({code:'dismissed'})}})},
 stop(){return new Promise(r=>{if(!rec)return r();stopRes=r;try{rec.stop()}catch(e){r()}setTimeout(r,1500)})}}}

/* IA: função eco-ai no Supabase */
async function toB64(blob){let b=blob;try{const bmp=await createImageBitmap(blob);const sc=Math.min(1,1568/Math.max(bmp.width,bmp.height));const c=document.createElement('canvas');c.width=Math.round(bmp.width*sc);c.height=Math.round(bmp.height*sc);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);b=await new Promise(r=>c.toBlob(r,'image/jpeg',.85))}catch(e){}
 const buf=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<buf.length;i+=32768)s+=String.fromCharCode.apply(null,buf.subarray(i,i+32768));return{type:b.type||'image/jpeg',data:btoa(s)}}
async function sample(input,opts){opts=opts||{};const messages=typeof input==='string'?[{role:'user',content:input}]:input;
 const images=opts.images?await Promise.all(opts.images.map(toB64)):undefined;
 const {data,error}=await sb.functions.invoke('eco-ai',{body:{messages,images,tier:opts.modelTier==='quick'?'quick':'default'}});
 if(error){let b={};try{b=await error.context.json()}catch(e){}throw{code:b.code==='no_key'?'none':b.code||'api',message:b.message||''}}
 return{text:data.text||'',truncated:false}}
sample.json=async(input,opts)=>{const r=await sample(input,opts);const m=String(r.text).match(/\{[\s\S]*\}/);if(!m)throw{code:'parse'};return JSON.parse(m[0])};
sample.limits=async()=>({images:true});

/* dados: tabelas eco_progress e eco_kv */
function doc(path){const m=path.match(/^data\/users\/[^/]+\/(progress|lists\/kv\/(.+))$/);if(!m)throw{code:'path'};const kv=m[2];
 const q=()=>kv?sb.from('eco_kv').select('data,updated_at').eq('user_id',user.id).eq('name',kv):sb.from('eco_progress').select('data,updated_at').eq('user_id',user.id);
 return{async get(){const{data,error}=await q().maybeSingle();if(error)throw error;return{exists:!!data,data:()=>data?{json:JSON.stringify(data.data),updated:data.updated_at}:undefined,metadata:{fromCache:false}}},
 async set(v){const row={user_id:user.id,data:JSON.parse(v.json),updated_at:v.updated||Date.now()};if(kv)row.name=kv;const{error}=await sb.from(kv?'eco_kv':'eco_progress').upsert(row);if(error)throw error},
 async delete(){const{error}=await(kv?sb.from('eco_kv').delete().eq('user_id',user.id).eq('name',kv):sb.from('eco_progress').delete().eq('user_id',user.id));if(error)throw error}}}
const db={doc};
const assets={async upload(f){const path=user.id+'/'+Date.now()+'-'+String(f.name||'arquivo').replace(/[^\w.\-]+/g,'_').slice(-80);const{error}=await sb.storage.from('eco-files').upload(path,f,{contentType:f.type||undefined});if(error)throw error;return{id:path}},
 async url(id){const{data,error}=await sb.storage.from('eco-files').createSignedUrl(id,3600);if(error)throw error;return data.signedUrl}};
const userApi={async id(){return user.id},async me(){return{id:user.id,name:(user.user_metadata&&user.user_metadata.name)||''}}};

let dic;const caps={tts,sample,db,assets,user:userApi};
window.claude={use:async n=>n==='dictation'?(dic===undefined?(dic=mkDictation()):dic):(caps[n]||null)};
window.ecoLogout=async()=>{await sb.auth.signOut();try{Object.keys(localStorage).filter(k=>k.startsWith('eco')).forEach(k=>localStorage.removeItem(k))}catch(e){}location.reload()};
window.ecoEmail=()=>user&&user.email||'';

/* tela de login */
let mode='in',msg='',busy=false;
function loginHtml(){return `<section class="hero" style="min-height:calc(100dvh - 56px)"><div class="w"><svg class="art" viewBox="0 0 420 120" aria-hidden="true"><rect x="56" y="14" width="300" height="80" rx="26" fill="rgba(0,0,0,.18)" transform="translate(7 9)"/><rect x="56" y="14" width="300" height="80" rx="26" fill="#fff"/><text x="92" y="66" font-family="Outfit,sans-serif" font-weight="800" font-size="30" fill="#1b1720">Let's practice!</text></svg>
 <h1>${mode==='up'?'Criar conta':mode==='reset'?'Recuperar senha':mode==='newpw'?'Nova senha':'Entrar no Eco'}</h1><p class="lead">Inglês americano com frases reais, escuta, fala e conversa.</p>
 <form id="lf" novalidate>
 ${mode==='up'?'<p><label for="ln">Seu nome</label><input type="text" id="ln" autocomplete="given-name" style="background:#fff;color:#1b1720;border-color:#fff"></p>':''}
 ${mode!=='newpw'?'<p><label for="le">E-mail</label><input type="text" inputmode="email" id="le" autocomplete="email" autocapitalize="off" style="background:#fff;color:#1b1720;border-color:#fff"></p>':''}
 ${mode!=='reset'?`<p><label for="lp">${mode==='newpw'?'Nova senha':'Senha'}</label><input type="password" id="lp" autocomplete="${mode==='in'?'current-password':'new-password'}" style="width:100%;font-size:18px;padding:13px 15px;border:2px solid #fff;border-radius:14px;background:#fff;color:#1b1720"></p>`:''}
 ${msg?`<p class="lvbox">${esc(msg)}</p>`:''}
 <button class="big" type="submit" ${busy?'disabled':''}>${busy?'Aguarde…':mode==='up'?'Criar conta':mode==='reset'?'Enviar link':mode==='newpw'?'Salvar senha':'Entrar'}</button></form>
 <div class="acts">${mode==='in'?'<button class="ghost" data-m="up">Criar conta</button><button class="ghost" data-m="reset">Esqueci a senha</button>':mode==='newpw'?'':'<button class="ghost" data-m="in">Já tenho conta</button>'}</div></div></section>`}
function showLogin(){const k={};['ln','le'].forEach(i=>{const e=$('#'+i);if(e)k[i]=e.value});document.body.classList.add('focus');$('#lvchip').hidden=true;$('#app').innerHTML=loginHtml();for(const i in k){const e=$('#'+i);if(e)e.value=k[i]}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(!b||user&&mode!=='newpw')return;mode=b.dataset.m;msg='';showLogin()});
document.addEventListener('submit',async e=>{if(e.target.id!=='lf')return;e.preventDefault();if(busy)return;
 const em=($('#le')||{}).value,pw=($('#lp')||{}).value,nm=($('#ln')||{}).value;
 if(mode!=='newpw'&&!/^\S+@\S+\.\S+$/.test(em||'')){msg='Digite um e-mail válido.';showLogin();return}
 if(mode!=='reset'&&(pw||'').length<6){msg='A senha precisa ter pelo menos 6 caracteres.';showLogin();return}
 busy=true;msg='';showLogin();const back=location.origin+location.pathname;let r;
 try{if(mode==='in')r=await sb.auth.signInWithPassword({email:em.trim(),password:pw});
  else if(mode==='up'){r=await sb.auth.signUp({email:em.trim(),password:pw,options:{data:{name:(nm||'').trim()},emailRedirectTo:back}});if(!r.error&&!r.data.session){mode='in';msg='Conta criada! Abra o link de confirmação que enviamos para '+em.trim()+' e depois entre.'}}
  else if(mode==='reset'){r=await sb.auth.resetPasswordForEmail(em.trim(),{redirectTo:back});if(!r.error){mode='in';msg='Se esse e-mail tiver conta, enviamos um link para criar uma nova senha.'}}
  else if(mode==='newpw'){r=await sb.auth.updateUser({password:pw});if(!r.error){mode='in';busy=false;boot(r.data.user);return}}
  if(r&&r.error)msg=/invalid login/i.test(r.error.message)?'E-mail ou senha incorretos.':/not confirmed/i.test(r.error.message)?'Confirme seu e-mail pelo link que enviamos antes de entrar.':/already registered/i.test(r.error.message)?'Esse e-mail já tem conta. Toque em Já tenho conta.':/rate limit/i.test(r.error.message)?'Muitas tentativas. Espere alguns minutos.':r.error.message}
 catch(err){msg='Sem conexão. Tente de novo.'}
 busy=false;if(!user)showLogin()});
let started=false;
function boot(u){user=u;if(started)return;started=true;document.body.classList.remove('focus');$('#lvchip').hidden=false;window.ECO_UID=u.id;window.startApp()}
sb.auth.onAuthStateChange((ev,s)=>{if(ev==='PASSWORD_RECOVERY'){user=s&&s.user;mode='newpw';msg='';showLogin();return}if(s&&s.user&&mode!=='newpw')boot(s.user);else if(s&&s.user)user=s.user});
sb.auth.getSession().then(({data})=>{if(data.session&&mode!=='newpw')boot(data.session.user);else if(!data.session)showLogin()});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
