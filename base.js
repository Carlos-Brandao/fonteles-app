// Peças comuns do telefone (index.html) e do painel (painel/): login do Google, Drive, fila de envio, ideia.
const SCOPE='https://www.googleapis.com/auth/drive',API='https://www.googleapis.com/drive/v3';
const RAIZ=new URL('.',document.currentScript.src).href; // o Google só aceita voltar pra raiz do app
const NOPAINEL=location.pathname.replace(/index\.html$/,'').endsWith('/painel/');
let TOKEN=null,F={},ARQ={},REC=null,OCUPADO=()=>!!REC;
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const carimbo=()=>new Date().toISOString().replace(/[:.]/g,'-');
const FON='@fonteles.co';

// ---------- login (redirecionamento; funciona no atalho do iPhone). O painel volta pela raiz com state=painel
function login(quieto){
  const u=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search=new URLSearchParams({client_id:CONFIG.clientId,redirect_uri:RAIZ,response_type:'token',scope:SCOPE,include_granted_scopes:'true',login_hint:localStorage.email||CONFIG.email||'',prompt:quieto?'none':'',state:NOPAINEL?'painel'+location.hash.replace('#','.'):'fone'});
  location.href=u;
}
// a entrada do Google vale 1 h. Ao vencer com o app aberto, tenta primeiro sem mostrar tela
function renova(){if(localStorage.entrou&&!sessionStorage.semQuieto){sessionStorage.semQuieto='1';login(true);}else login();}
// com mais de uma conta no navegador o Google só entra sozinho se souber qual é. Fica só neste aparelho, e só da conta que tem os arquivos
async function lembraConta(){
  if(localStorage.email||!ARQ['semana.json'])return;
  try{const r=await fetch(API+'/about?fields=user(emailAddress)',{headers:{Authorization:'Bearer '+TOKEN}});if(r.ok)localStorage.email=(await r.json()).user.emailAddress||'';}catch(e){}
}
function pegaToken(){
  const h=new URLSearchParams(location.hash.slice(1)),volta=(h.get('state')||'').match(/^painel(?:\.(\w+))?$/),velha=h.get('state')==='antigo'; // antigo.html: tela de gravar anterior, de reserva
  if(h.has('error'))sessionStorage.semQuieto='1';
  if(h.has('access_token')){
    localStorage.tk=JSON.stringify({t:h.get('access_token'),exp:Date.now()+(+h.get('expires_in')-60)*1000});
    localStorage.entrou='1';delete sessionStorage.semQuieto;
  }
  if(volta&&!NOPAINEL){location.replace(RAIZ+'painel/'+(volta[1]?'#'+volta[1]:''));return null;}
  if(velha){location.replace(RAIZ+'antigo.html');return null;}
  if(h.has('error')||h.has('access_token'))history.replaceState(null,'',location.pathname);
  try{const k=JSON.parse(localStorage.tk||'null');if(k&&k.exp>Date.now())TOKEN=k.t;}catch(e){}
  return !!TOKEN;
}
// true = pode seguir; false = a tela de entrar já foi mostrada (ou a página está indo pro Google)
function entra(caixa){
  const r=pegaToken();if(r)return true;if(r===null)return false;
  if((localStorage.entrou||localStorage.tk)&&!sessionStorage.semQuieto&&navigator.onLine!==false){caixa.innerHTML='<div class="empty">Entrando…</div>';sessionStorage.semQuieto='1';login(true);return false;}
  caixa.innerHTML='<div class="card entrar"><h3>Entrar</h3><p class="st">'+(sessionStorage.ideia?'O link que você mandou está guardado. ':'')+'Entre com o Google da conta do Drive. Este aparelho lembra a conta e tenta entrar sozinho depois.</p><div class="row"><button class="p" onclick="login()">Entrar com Google</button></div></div>';return false;
}

// ---------- Drive
async function g(path,opt={}){
  const r=await fetch(path.startsWith('http')?path:API+path,{...opt,headers:{Authorization:'Bearer '+TOKEN,...(opt.headers||{})}});
  if(r.status===401){localStorage.removeItem('tk');if(!OCUPADO()&&!window.NACAM&&!SOLTOS)renova();throw new Error('login');}
  if(!r.ok)throw new Error(r.status+' '+(await r.text()).slice(0,200));
  return r;
}
const q=encodeURIComponent,PASTA='application/vnd.google-apps.folder';
async function lista(pid,filtro=''){
  let fs=[],pg='';
  do{const r=await (await g(`/files?q=${q(`'${pid}' in parents and trashed=false${filtro}`)}&fields=nextPageToken,files(id,name,mimeType,size,createdTime)&orderBy=name&pageSize=200${pg?'&pageToken='+pg:''}`)).json();fs=fs.concat(r.files);pg=r.nextPageToken;}while(pg);
  return fs;
}
async function criaPasta(nome,pai){return (await (await g('/files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:nome,mimeType:PASTA,parents:[pai]})})).json()).id;}
async function abreDrive(){
  const r=await lista('root',` and name='Fonteles App' and mimeType='${PASTA}'`);
  F.root=r.length?r[0].id:await criaPasta('Fonteles App','root');
  for(const f of await lista(F.root)){if(f.mimeType===PASTA)F[f.name]=F[f.name]||f.id;else ARQ[f.name]=f.id;}
  for(const n of ['referencias','gravacoes','pra-aprovar','aprovacoes','ideias','ensaios','lotes','lotes-decisoes'])if(!F[n])F[n]=await criaPasta(n,F.root);
  lembraConta();
}
async function texto(id){return (await g(`/files/${id}?alt=media`)).text();}
async function jsonDe(nome){return ARQ[nome]?JSON.parse(await texto(ARQ[nome])):null;}
async function blobUrl(id,box){
  const r=await g(`/files/${id}?alt=media`),tot=+r.headers.get('content-length')||0;
  if(!box||!r.body)return URL.createObjectURL(await r.blob());
  const rd=r.body.getReader(),parts=[];let n=0;
  for(;;){const {done,value}=await rd.read();if(done)break;parts.push(value);n+=value.length;
    box.innerHTML=`<div class="bar"><i style="width:${tot?n/tot*100:0}%"></i></div><div class="st">Baixando ${(n/1e6).toFixed(1)}${tot?' de '+(tot/1e6).toFixed(1):''} MB…</div>`;}
  return URL.createObjectURL(new Blob(parts,{type:r.headers.get('content-type')||'video/mp4'}));
}
function sobe(blob,nome,pid,onp){
  return new Promise(async(ok,err)=>{
    try{
      const r=await g('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',{method:'POST',headers:{'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':blob.type||'application/octet-stream'},body:JSON.stringify({name:nome,parents:[pid]})});
      const x=new XMLHttpRequest();x.open('PUT',r.headers.get('Location'));
      x.upload.onprogress=e=>e.lengthComputable&&onp&&onp(e.loaded/e.total);
      x.onload=()=>x.status<300?ok(JSON.parse(x.responseText)):err(new Error(x.status));
      x.onerror=()=>err(new Error('rede'));x.send(blob);
    }catch(e){err(e)}
  });
}
const salvaJson=(obj,nome,pid)=>sobe(new Blob([JSON.stringify(obj,null,1)],{type:'application/json'}),nome,pid);

// ---------- fila: o que foi gravado fica guardado no aparelho até chegar no Drive
const VOO=new Set();let SOLTOS=0; // SOLTOS: não coube no aparelho, só existe nesta página
const trava=(k,f)=>navigator.locks?navigator.locks.request('fila-'+k,{ifAvailable:true},l=>l?f():null):f(); // telefone e painel abertos juntos não mandam duas vezes
const banco=()=>new Promise((ok,er)=>{const r=indexedDB.open('fonteles',1);r.onupgradeneeded=()=>r.result.createObjectStore('fila',{autoIncrement:true});r.onsuccess=()=>ok(r.result);r.onerror=()=>er(r.error);});
async function fila(modo,f){const d=await banco();try{return await new Promise((ok,er)=>{const t=d.transaction('fila',modo),r=f(t.objectStore('fila'));t.oncomplete=()=>ok(r.result);t.onerror=t.onabort=()=>er(t.error);});}finally{d.close();}}
async function guardaESobe(blob,nome,pid,onp){
  let k=null;try{k=await fila('readwrite',o=>o.add({blob,nome,pid}));VOO.add(k);}catch(e){SOLTOS++;}
  const vai=async()=>{const r=await sobe(blob,nome,pid,onp);if(k!==null)await fila('readwrite',o=>o.delete(k)).catch(()=>{});return r;};
  try{if(k!==null)return await trava(k,vai);const r=await vai();SOLTOS--;return r;}finally{if(k!==null)VOO.delete(k);}
}
async function guardadas(){try{return (await fila('readonly',o=>o.getAll())).map(x=>x.nome);}catch(e){return [];}}
let aoEnviar=()=>{};
async function reenvia(){
  const cx=$('#fila');let ks=[];try{ks=await fila('readonly',o=>o.getAllKeys());}catch(e){return;}
  ks=ks.filter(k=>!VOO.has(k));if(!ks.length){cx.innerHTML='';return;}
  let n=0;
  for(const k of ks){
    if(VOO.has(k))continue;VOO.add(k);
    try{await trava(k,async()=>{const x=await fila('readonly',o=>o.get(k));if(!x)return;
      cx.textContent=`Enviando o que ficou guardado, ${n+1} de ${ks.length}… não feche.`;
      await sobe(x.blob,x.nome,x.pid);await fila('readwrite',o=>o.delete(k));n++;});
    }catch(e){cx.innerHTML=`${ks.length-n===1?'1 envio guardado':(ks.length-n)+' envios guardados'} neste aparelho, sem sair ainda. <div class="row"><button onclick="reenvia()">Enviar agora</button></div>`;return;}
    finally{VOO.delete(k);}
  }
  cx.innerHTML=n?'<span class="done">✓ O que estava guardado foi enviado.</span>':'';if(n)aoEnviar();
}

// ---------- áudio: toca uma vez grava, toca de novo para. aoFim(blob, segundos)
async function gravaSom(btn,rotulo,aoFim){
  if(REC){REC.stop();return;}
  let st;try{st=await navigator.mediaDevices.getUserMedia({audio:true});}catch(e){alert('Sem acesso ao microfone.');return;}
  const mime=MediaRecorder.isTypeSupported('audio/mp4')?'audio/mp4':'audio/webm',ch=[],ini=Date.now();
  REC=new MediaRecorder(st,{mimeType:mime});REC.ondataavailable=e=>e.data.size&&ch.push(e.data);
  const tk=setInterval(()=>btn.textContent=`■ Parar · ${Math.floor((Date.now()-ini)/1000)} s`,500);
  REC.onstop=()=>{clearInterval(tk);st.getTracks().forEach(t=>t.stop());REC=null;btn.classList.remove('rec');btn.textContent=rotulo;aoFim(new Blob(ch,{type:mime}),Math.round((Date.now()-ini)/1000));};
  REC.start(1000);btn.classList.add('rec');btn.textContent='■ Parar · 0 s';
}

// ---------- ideia: um lugar só (fala, escreve, cola link ou manda vídeo)
let IDEIA={},PRAQUEM=[];
const CONTAS=[['fonteles','@fonteles.co'],['asx','@asx.promotora'],['credjuntos','@credjuntos']]; // vai no txt da ideia, linha "contas:"
const lerContas=x=>{const l=(x.match(/^\s*contas\s*:(.*)$/im)||['',''])[1].toLowerCase();return CONTAS.filter(c=>l.includes(c[1])).map(c=>c[1]);};
function marcaConta(b,c){PRAQUEM=PRAQUEM.includes(c)?PRAQUEM.filter(x=>x!==c):[...PRAQUEM,c];b.setAttribute('aria-pressed',PRAQUEM.includes(c));$('#idSt').innerHTML='';}
function caixaIdeia(ja){PRAQUEM=ja||[];return `<textarea id="idTx" placeholder="Escreve a ideia ou cola o link do reel"></textarea>
  <div class="row"><button id="idMic" onclick="gravaSom(this,'🎙 Falar de novo',(b,s)=>{IDEIA.audio=b;IDEIA.s=s;ideiaMidia();})">🎙 Falar</button><button onclick="$('#idArq').click()">▶ Vídeo ou print</button></div>
  <input type="file" id="idArq" accept="video/*,image/*" class="hide" onchange="IDEIA.arq=this.files[0];this.value='';ideiaMidia()">
  <div class="st" id="idMd"></div><div class="qt" id="qt0">Pra qual conta? Pode marcar mais de uma</div><div class="qc" role="group" aria-labelledby="qt0">${CONTAS.map(([g,c])=>`<button class="${g}" aria-pressed="${PRAQUEM.includes(c)}" onclick="marcaConta(this,'${c}')">${c}</button>`).join('')}</div>
  <div class="row"><button class="p" onclick="mandaIdeia()">Mandar</button></div><div id="idSt"></div>`;}
function ideiaMidia(){const l=[];if(IDEIA.link)l.push(/tiktok/i.test(IDEIA.link)?'link do TikTok':/instagram/i.test(IDEIA.link)?'link do Instagram':'link');if(IDEIA.audio)l.push(`áudio de ${Math.floor(IDEIA.s/60)}:${String(IDEIA.s%60).padStart(2,'0')}`);if(IDEIA.arq)l.push(IDEIA.arq.type.startsWith('image')?'1 imagem':'1 vídeo');
  $('#idMd').innerHTML=l.length?`<span class="done">✓ ${l.join(' e ')} pra mandar</span> <button class="mini" onclick="IDEIA={};ideiaMidia()">Tirar</button>`:'';}
let aoMandar=()=>{};
async function mandaIdeia(){
  if(REC){alert('Para a gravação primeiro.');return;}
  const cru=$('#idTx').value.trim(),cx=$('#idSt'),{audio,arq,link}=IDEIA;
  if(!cru&&!audio&&!arq&&!link){alert('Fala, escreve ou cola um link.');return;}
  if(!PRAQUEM.length){cx.innerHTML='<div class="falta" role="alert">Marca pra qual conta é.</div>';return;}
  const contas=[...PRAQUEM],lk=link||(cru.match(/https?:\/\/\S+/)||[''])[0],tx=cru.replace(lk,'').trim(),nome='ideia__'+carimbo(),ps=[];
  cx.innerHTML='<div class="st">Mandando…</div>';IDEIA={};$('#idTx').value='';ideiaMidia();PRAQUEM=[];document.querySelectorAll('.qc button').forEach(b=>b.setAttribute('aria-pressed',false));
  const barra=p=>{const i=cx.querySelector('.bar i');if(i)i.style.width=p*100+'%';else cx.innerHTML='<div class="bar"><i></i></div><div class="st">Mandando… não feche.</div>';};
  if(audio)ps.push(guardaESobe(audio,`${nome}__audio.${audio.type.includes('mp4')?'m4a':'webm'}`,F.ideias,barra));
  if(arq){const im=arq.type.startsWith('image');ps.push(guardaESobe(arq,`${nome}__${im?'print':'video'}.${(arq.name.split('.').pop()||(im?'jpg':'mp4')).toLowerCase()}`,F.ideias,barra));}
  ps.push(guardaESobe(new Blob([`link: ${lk}\ncontas: ${contas.join(', ')}\nbriefing: ${tx}\n${audio?'audio: 1\n':''}${arq?(arq.type.startsWith('image')?'print':'video')+': 1\n':''}`],{type:'text/plain'}),nome+'.txt',F.ideias));
  const ok=(await Promise.allSettled(ps)).every(r=>r.status==='fulfilled');
  cx.innerHTML=ok?'<div class="st done">✓ Chegou no Estúdio.</div>':'<div class="st">Sem internet agora. Ficou guardada neste aparelho e vai sozinha quando você abrir de novo.</div>';
  delete sessionStorage.ideia;
  aoMandar({id:nome,quando:new Date().toISOString(),link:lk,texto:tx,contas,audio:!!audio,video:!!arq,etapa:'ideia',falta:ok?'Chegou. O Estúdio ainda vai ler':'Guardada neste aparelho, ainda não saiu'});
}

// ---------- o que espera o OK dele: vídeos do @fonteles.co e lote das empresas
let LOTE=null,PRA=[],DEC=new Set(),APV=[];
async function pegaLote(){
  const fs=await lista(F.lotes),at=fs.find(f=>f.name==='atual.json');if(!at)return null;
  const L=JSON.parse(await texto(at.id));L.fs=fs;L.dec={};
  // vale a resposta mais nova de cada peça, e só se for da mesma versão do arquivo
  for(const f of await lista(F['lotes-decisoes'],` and name contains '${L.lote}'`)){const [lt,id,vs,d,ts]=f.name.replace(/\.json$/,'').split('__');if(lt===L.lote&&(!L.dec[id]||ts>L.dec[id].ts))L.dec[id]={vs,d,ts};}
  return L;
}
const respLote=p=>{const d=LOTE.dec[p.id];return d&&d.vs===p.versao?d.d:'';};
const faltam=()=>LOTE?LOTE.pecas.filter(p=>!respLote(p)):[];
const ehVideo=f=>f.mimeType.startsWith('video')||/\.(mp4|mov|m4v|webm)$/i.test(f.name);
const semOk=()=>PRA.filter(f=>ehVideo(f)&&!DEC.has(f.name));
async function pegaEspera(){
  [PRA,APV,LOTE]=await Promise.all([lista(F['pra-aprovar']),lista(F.aprovacoes),pegaLote()]);
  DEC=new Set(APV.map(f=>f.name.replace(/( \(\d+\))?\.json$/,'').replace(/__\d{4}-\d\d-\d\dT[\w-]+$/,'')));
}
const nEspera=()=>semOk().length+faltam().length;
