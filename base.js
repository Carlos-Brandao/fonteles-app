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
  const r=pegaToken();if(r===null)return false;
  if(CONFIG.ponte&&localStorage.ap){PONTE=localStorage.ap;rodape();return true;}
  if(r)return true;
  if((localStorage.entrou||localStorage.tk)&&!sessionStorage.semQuieto&&navigator.onLine!==false){caixa.innerHTML='<div class="empty">Entrando…</div>';sessionStorage.semQuieto='1';login(true);return false;}
  if(CONFIG.ponte){telaSenha(caixa);return false;}
  caixa.innerHTML='<div class="card entrar"><h3>Entrar</h3><p class="st">'+(sessionStorage.ideia?'O link que você mandou está guardado. ':'')+'Entre com o Google da conta do Drive. Este aparelho lembra a conta e tenta entrar sozinho depois.</p><div class="row"><button class="p" onclick="login()">Entrar com Google</button></div></div>';return false;
}

// ---------- senha: digita uma vez, o aparelho ganha uma chave própria e conversa com a ponte (Apps Script), que só alcança a pasta do app
let PONTE=null,ADIANT=null,LOTEP=[];
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join(''),sorteia=n=>hex(crypto.getRandomValues(new Uint8Array(n))),espera=ms=>new Promise(r=>setTimeout(r,ms));
const sha=async t=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)));
// a senha não sai do aparelho: vai só este resumo, caro de adivinhar
async function resumo(senha,sal){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(senha.normalize('NFKC')),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:Uint8Array.from(sal.match(/../g),x=>parseInt(x,16)),iterations:600000},k,256));}
async function chama(corpo){
  const r=await fetch(CONFIG.ponte,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(corpo)});
  let j;try{j=JSON.parse(await r.text());}catch(e){throw new Error('o Google não respondeu direito');}
  if(j.erro==='aparelho'){localStorage.removeItem('ap');semGaveta();if(!OCUPADO()&&!window.NACAM&&!SOLTOS)location.reload();throw new Error('login');}
  return j;
}
const LEITURA=['abre','lista','texto','pedaco','estado','aparelhos'];
async function manda1(ops){ // ler de novo não faz mal; criar arquivo não se repete sozinho
  const vai=()=>chama({ch:PONTE,ops:ops.map(o=>[o.a,o.d])}).then(j=>{if(!j.r)throw new Error(j.erro||'falha');return j.r;});
  try{const r=await vai().catch(async e=>{if(e.message==='login'||!ops.every(o=>LEITURA.includes(o.a)))throw e;await espera(1500);return vai();});
    ops.forEach((o,i)=>'ok' in r[i]?o.ok(r[i].ok):o.er(new Error(r[i].erro)));}
  catch(e){ops.forEach(o=>o.er(e));}
}
// pedidos leves do mesmo instante vão juntos; os pesados, sozinhos
const ponte=(a,d={})=>new Promise((ok,er)=>{const o={a,d,ok,er};if(!['lista','texto'].includes(a)){manda1([o]);return;}
  LOTEP.push(o);if(LOTEP.length===1)setTimeout(()=>{const l=LOTEP;LOTEP=[];while(l.length)manda1(l.splice(0,20));},5);});
const deB64=b=>{const s=atob(b),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u;};
const praB64=b=>new Promise((ok,er)=>{const f=new FileReader();f.onload=()=>ok(f.result.slice(f.result.indexOf(',')+1));f.onerror=()=>er(f.error);f.readAsDataURL(b);});
const adiantado=(t,id)=>{if(!ADIANT||ADIANT.ate<Date.now()||!(id in ADIANT[t]))return null;const x=ADIANT[t][id];delete ADIANT[t][id];return x;}; // veio junto na abertura; vale uma vez
async function baixaPonte(id,box){ // pedaço pequeno e muitos juntos: na medição com o Drive real foi 2 vezes mais rápido que pedaço grande
  const MB=1048576,a=await ponte('pedaco',{id,de:0,n:MB/4}),ps=[deB64(a.b)],ini=[];let n=ps[0].length;
  const conta=()=>{if(box)box.innerHTML=`<div class="bar"><i style="width:${n/a.tam*100}%"></i></div><div class="st">Baixando ${(n/1e6).toFixed(1)} de ${(a.tam/1e6).toFixed(1)} MB…</div>`;};
  for(let de=n,i=1;de<a.tam;de+=MB)ini.push([i++,de]);if(ini.length)conta();
  await Promise.all(Array.from({length:14},async()=>{while(ini.length){const [i,de]=ini.shift(),u=deB64((await ponte('pedaco',{id,de,n:MB})).b);ps[i]=u;n+=u.length;conta();}}));
  return URL.createObjectURL(new Blob(ps,{type:a.tipo||'video/mp4'}));
}
const PUTDIRETO=(url,blob,onp)=>new Promise((ok,err)=>{const x=new XMLHttpRequest();x.open('PUT',url);x.upload.onprogress=e=>e.lengthComputable&&onp&&onp(e.loaded/e.total);x.onload=()=>x.status<300?ok(JSON.parse(x.responseText)):err(new Error(x.status));x.onerror=()=>err(new Error('rede'));x.send(blob);});
async function sobePonte(blob,nome,pid,onp){
  const tipo=(blob.type||'').split(';')[0];
  if(blob.size<1e6){const r=await ponte('pequeno',{nome,pid,tipo,b:await praB64(blob)});onp&&onp(1);return r.arq;}
  let e=await ponte('envio',{nome,pid,tipo,tam:blob.size});if(e.feito)return e.arq;
  const url=e.url;
  if(!window.SEMDIRETO)try{return await PUTDIRETO(url,blob,onp);}catch(x){}
  e=await ponte('estado',{url,tam:blob.size}); // o direto pode ter chegado sem avisar, ou parado no meio
  if(!e.feito)window.SEMDIRETO=true;
  for(let falhas=0;!e.feito;){
    try{e=await ponte('parte',{url,de:e.ate,tam:blob.size,b:await praB64(blob.slice(e.ate,e.ate+6*1024*1024))});falhas=0;if(!e.feito&&onp)onp(e.ate/blob.size);}
    catch(x){if(x.message==='login'||++falhas>3)throw x;await espera(1500*falhas);e=await ponte('estado',{url,tam:blob.size});}
  }
  return e.arq;
}
const nomeAparelho=()=>{const u=navigator.userAgent;return (/iPhone/.test(u)?'iPhone':/iPad/.test(u)?'iPad':/Mac/.test(u)?'Mac':/Android/.test(u)?'Android':'Computador')+(navigator.standalone||matchMedia('(display-mode: standalone)').matches?', ícone na tela':', navegador');};
const diz=(t,ruim)=>{const s=$('#seSt');if(s){s.className=ruim?'st falta':'st';s.textContent=t;}};
const campo=(id,ph,ac)=>`<input id="${id}" type="password" autocomplete="${ac}" placeholder="${ph}" aria-label="${ph}" required style="display:block;width:100%;min-height:48px;margin-top:10px;padding:0 14px;border-radius:10px;border:1px solid var(--li);background:transparent;color:inherit;font:inherit;font-size:16px">`;
const formSenha=(nova,bt)=>`<form onsubmit="event.preventDefault();${nova?'criaSenha()':'usaSenha()'}"><input type="text" name="username" autocomplete="username" value="Fonteles" class="hide" style="display:none" tabindex="-1" aria-hidden="true">${campo('se1',nova?'Senha nova, 8 letras ou mais':'Sua senha',nova?'new-password':'current-password')}${nova?campo('se2','Repete a senha','new-password'):''}<div class="row"><button class="p" id="seBt">${bt}</button></div><div class="st" id="seSt" role="status"></div></form>`;
function telaSenha(caixa){caixa.innerHTML=`<div class="card entrar"><h3>Entrar</h3><p class="st">${sessionStorage.ideia?'O link que você mandou está guardado. ':''}Digita sua senha. É só uma vez neste aparelho.</p>${formSenha(false,'Entrar')}<p class="st" style="margin-top:22px">Ainda não criou ou esqueceu?</p><div class="row"><button onclick="sessionStorage.senha='1';login()">Entrar com Google</button></div></div>`;}
const minutos=ms=>`${Math.ceil(ms/60e3)} min`;
async function comSenha(f){
  const b=$('#seBt');if(b.disabled)return;
  if(SOLTOS)return diz('Tem gravação saindo. Fecha aqui e espera ela chegar.',true); // entrar recarrega a página
  b.disabled=true;
  try{await f();}catch(e){if(e.message!=='login')diz(navigator.onLine===false?'Sem internet agora.':'Não deu agora. Tenta de novo.',true);}finally{b.disabled=false;}
}
function ligaAparelho(ch){localStorage.ap=ch;for(const k of ['tk','entrou','email'])localStorage.removeItem(k);delete sessionStorage.semQuieto;delete sessionStorage.senha;location.reload();}
const usaSenha=()=>comSenha(async()=>{
  const v=$('#se1').value;diz('Conferindo…');
  const s=await chama({a:'sal'});if(!s.tem)return diz('Ainda não tem senha. Entra com o Google só desta vez pra criar.',true);
  if(s.espera)return diz(`Muitas tentativas erradas. Espera ${minutos(s.espera)} ou entra com o Google.`,true);
  const ch=sorteia(32),r=await chama({a:'entrar',k:await resumo(v,s.sal),ch,nome:nomeAparelho()});
  if(r.ok)return ligaAparelho(ch);
  if(r.espera)return diz(`Muitas tentativas erradas. Espera ${minutos(r.espera)} ou entra com o Google.`,true);
  if(r.erro!=='senha')throw new Error(r.erro);diz('Senha errada. Tenta de novo.',true);$('#se1').select();
});
// criar ou trocar exige estar com o Google: o app deixa na pasta do Drive uma prova que só o dono consegue pôr
const criaSenha=()=>comSenha(async()=>{
  const v=$('#se1').value;if(v.length<8)return diz('Precisa de 8 letras ou números, no mínimo.',true);if(v!==$('#se2').value)return diz('As duas não estão iguais.',true);
  diz('Criando…');const s=sorteia(32),sal=sorteia(16),ch=sorteia(32),k=await resumo(v,sal);
  const f=await sobe(new Blob(['prova']),await sha(s)+'.prova',F.root),r=await chama({a:'criar',prova:f.id,s,sal,k,ch,nome:nomeAparelho()});
  if(!r.ok)throw new Error(r.erro);ligaAparelho(ch);
});
// a senha ocupa a tela inteira: nunca aparece junto com os cards
const fechaSenha=()=>{const c=$('#senha');if(c)c.remove();};
function caixaSenha(){
  let c=$('#senha');if(c)return c.firstChild;
  c=document.createElement('dialog');c.id='senha';c.setAttribute('aria-label','Senha');c.style.cssText='position:fixed;inset:0;margin:0;width:100%;max-width:none;height:100%;max-height:none;border:0;border-radius:0;background:var(--bg);color:var(--tx);overflow:auto;padding:calc(env(safe-area-inset-top) + 18px) 18px calc(28px + env(safe-area-inset-bottom))';
  c.innerHTML='<div style="max-width:420px;margin:0 auto"></div>';c.addEventListener('close',fechaSenha);document.body.append(c);c.showModal();return c.firstChild;
}
// entrou com o Google: o convite é só um link no rodapé. A tela da senha abre sozinha se ele veio do "não criou ou esqueceu" ou do "trocar"
async function convida(){
  if(!CONFIG.ponte||PONTE||!ARQ['semana.json']||$('#rodape'))return;
  const quis=sessionStorage.senha,ini=Date.now();delete sessionStorage.senha;
  let s;try{s=await chama({a:'sal'});}catch(e){return;}
  rodape(s.tem?'Usar minha senha neste aparelho':'Criar minha senha',()=>abreForm(!s.tem));
  if(quis&&Date.now()-ini<ESPERASENHA&&!$('#dlg').open)abreForm(quis==='nova'||!s.tem);
}
const ESPERASENHA=5000;
function abreForm(nova){if(OCUPADO())return;caixaSenha().innerHTML=`<div class="card entrar"><h3>${nova?'Senha nova':'Sua senha'}</h3><p class="st">${nova?'Só você sabe esta senha. Digita uma vez em cada aparelho. Criar outra desliga os aparelhos antigos.':'Digita uma vez e o Google não aparece mais aqui.'}</p>${formSenha(nova,nova?'Criar senha':'Entrar')}<div class="row">${nova?'':'<button onclick="abreForm(true)">Esqueci, criar outra</button>'}<button onclick="fechaSenha()">Agora não</button></div></div>`;$('#se1').focus();}
function rodape(t='Senha e aparelhos',f=verAparelhos){if($('#rodape'))return;const p=document.createElement('p');p.id='rodape';p.className='st';p.style.cssText='text-align:center;margin:22px 0';p.innerHTML=`<button class="mini" style="min-height:44px">${t}</button>`;p.firstChild.onclick=()=>f();$('#app').after(p);}
async function verAparelhos(){
  if(OCUPADO())return;const c=caixaSenha(),dt=q=>new Date(q).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});c.innerHTML='<div class="card" style="padding:16px"><span class="st">Abrindo…</span></div>';
  try{const l=await ponte('aparelhos');c.innerHTML=`<div class="card" style="padding:16px"><b>Aparelhos com a sua senha</b>${l.map(a=>`<div class="row" style="align-items:center;flex-wrap:nowrap"><span style="flex:1">${esc(a.nome)}<br><span class="st">${a.eu?'este aparelho':'usado em '+dt(a.visto)}</span></span><button style="flex:0 0 auto;padding:0 16px" onclick="tiraAparelho('${a.id}',${a.eu})">Desligar</button></div>`).join('')}<div class="row"><button onclick="trocaSenha()">Trocar senha</button><button onclick="fechaSenha()">Fechar</button></div></div>`;}
  catch(e){if(e.message!=='login')c.innerHTML='<div class="card" style="padding:16px"><span class="st">Não abriu agora.</span><div class="row"><button onclick="fechaSenha()">Fechar</button></div></div>';}
}
async function tiraAparelho(id,eu){if(!confirm(eu?'Desligar este aparelho? Vai pedir a senha de novo.':'Desligar este aparelho? Ele vai pedir a senha de novo.'))return;try{await ponte('cancela',{id});}catch(e){alert('Não deu agora. Tenta de novo.');return;}if(eu){localStorage.removeItem('ap');await semGaveta();location.reload();}else verAparelhos();}
function trocaSenha(){if(confirm('Pra trocar, entra com o Google só desta vez.')){localStorage.removeItem('ap');sessionStorage.senha='nova';login();}}

// ---------- Drive
async function g(path,opt={}){
  const r=await fetch(path.startsWith('http')?path:API+path,{...opt,headers:{Authorization:'Bearer '+TOKEN,...(opt.headers||{})}});
  if(r.status===401){localStorage.removeItem('tk');if(!OCUPADO()&&!window.NACAM&&!SOLTOS)renova();throw new Error('login');}
  if(!r.ok)throw new Error(r.status+' '+(await r.text()).slice(0,200));
  return r;
}
const q=encodeURIComponent,PASTA='application/vnd.google-apps.folder';
async function lista(pid,filtro=''){
  if(PONTE){const c=(filtro.match(/contains '([^']*)'/)||['',''])[1],l=adiantado('listas',pid);return l?l.filter(f=>f.name.includes(c)):ponte('lista',{pid,contem:c});}
  let fs=[],pg='';
  do{const r=await (await g(`/files?q=${q(`'${pid}' in parents and trashed=false${filtro}`)}&fields=nextPageToken,files(id,name,mimeType,size,createdTime)&orderBy=name&pageSize=200${pg?'&pageToken='+pg:''}`)).json();fs=fs.concat(r.files);pg=r.nextPageToken;}while(pg);
  return fs;
}
async function criaPasta(nome,pai){return (await (await g('/files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:nome,mimeType:PASTA,parents:[pai]})})).json()).id;}
async function abreDrive(){
  if(PONTE){const r=await ponte('abre',{quer:NOPAINEL?'painel.json':'semana.json'});F=r.F;ARQ=r.ARQ;ADIANT={listas:r.listas,textos:r.textos,ate:Date.now()+6e4};return;}
  const r=await lista('root',` and name='Fonteles App' and mimeType='${PASTA}'`);
  F.root=r.length?r[0].id:await criaPasta('Fonteles App','root');
  for(const f of await lista(F.root)){if(f.mimeType===PASTA)F[f.name]=F[f.name]||f.id;else ARQ[f.name]=f.id;}
  for(const n of ['referencias','gravacoes','pra-aprovar','aprovacoes','ideias','ensaios','lotes','lotes-decisoes'])if(!F[n])F[n]=await criaPasta(n,F.root);
  lembraConta();
  const quer=sessionStorage.senha,c=convida();if(quer)await Promise.race([c,espera(ESPERASENHA)]); // a senha vem antes dos cards, sem segurar o app se a ponte demorar
}
async function texto(id){if(PONTE)return adiantado('textos',id)??ponte('texto',{id});return (await g(`/files/${id}?alt=media`)).text();}
async function jsonDe(nome){return ARQ[nome]?JSON.parse(await texto(ARQ[nome])):null;}
async function blobUrl(id,box){
  if(PONTE)return baixaPonte(id,box);
  const r=await g(`/files/${id}?alt=media`),tot=+r.headers.get('content-length')||0;
  if(!box||!r.body)return URL.createObjectURL(await r.blob());
  const rd=r.body.getReader(),parts=[];let n=0;
  for(;;){const {done,value}=await rd.read();if(done)break;parts.push(value);n+=value.length;
    box.innerHTML=`<div class="bar"><i style="width:${tot?n/tot*100:0}%"></i></div><div class="st">Baixando ${(n/1e6).toFixed(1)}${tot?' de '+(tot/1e6).toFixed(1):''} MB…</div>`;}
  return URL.createObjectURL(new Blob(parts,{type:r.headers.get('content-type')||'video/mp4'}));
}
function sobe(blob,nome,pid,onp){
  if(PONTE)return sobePonte(blob,nome,pid,onp);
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
let LOTE=null,PRA=[],DEC=new Set(),APV=[],LEVES=[];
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
  [PRA,APV,LOTE,LEVES]=await Promise.all([lista(F['pra-aprovar']),lista(F.aprovacoes),pegaLote(),lista(F.ensaios,` and name contains 'leve__'`).catch(()=>[])]);
  DEC=new Set(APV.map(f=>f.name.replace(/( \(\d+\))?\.json$/,'').replace(/__\d{4}-\d\d-\d\dT[\w-]+$/,'')));
}
const nEspera=()=>semOk().length+faltam().length;
// cópia leve só pra ver (radar/leves.py). O tamanho do original vai no nome: se o vídeo mudou, a cópia velha não serve
const leveDe=f=>LEVES.find(x=>x.name===`leve__${f.size}__${f.name}.mp4`);
const VINDO={};
// gaveta: banco próprio, separado da fila das gravações
const abreGaveta=()=>new Promise((ok,er)=>{const r=indexedDB.open('fonteles-leves',1);r.onupgradeneeded=()=>r.result.createObjectStore('v');r.onsuccess=()=>ok(r.result);r.onerror=()=>er(r.error);});
async function gaveta(modo,f){try{const d=await abreGaveta();try{return await new Promise((ok,er)=>{const t=d.transaction('v',modo),r=f(t.objectStore('v'));t.oncomplete=()=>ok(r&&r.result);t.onerror=t.onabort=()=>er(t.error);});}finally{d.close();}}catch(e){return null;}}
const semGaveta=()=>gaveta('readwrite',o=>o.clear());
// baixa uma vez por aparelho: a cópia leve fica guardada nele até o vídeo sair do app
function pegaVideo(f,box,cheio){
  const l=!cheio&&leveDe(f),a=l||f,k=a.id+a.size;
  return VINDO[k]||(VINDO[k]=(async()=>{
    const t=l&&await gaveta('readonly',o=>o.get(l.name));if(t&&t.size===+l.size)return URL.createObjectURL(t);
    const u=await blobUrl(a.id,box);
    if(l){const b=await fetch(u).then(r=>r.blob()).catch(()=>null);if(b)await gaveta('readwrite',o=>o.put(b,l.name));}
    return u;
  })().catch(e=>{delete VINDO[k];throw e;}));
}
async function limpaGaveta(){const v=new Set(LEVES.map(l=>l.name)),ks=v.size&&await gaveta('readonly',o=>o.getAllKeys())||[];for(const k of ks)if(!v.has(k))await gaveta('readwrite',o=>o.delete(k));}
