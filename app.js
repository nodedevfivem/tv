/* NODE TV player */
{
const $=i=>document.getElementById(i),cv=$('cv'),x=cv.getContext('2d'),W=480,H=360,tv=$('tv'),vd=$('vd'),
calm=matchMedia('(prefers-reduced-motion:reduce)').matches,esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt()};`),
cap=s=>s[0].toUpperCase()+s.slice(1),now=()=>performance.now();
let C=[],dial=[],land={},st={id:'',vol:6,fav:[],country:'',cat:''},on=false,state='off',cur=-1,until=0,splash=0,hls,wait,skip,skips=0,rot=0,osdT,sleepEnd=0,si=0,shown=0;
try{st={...st,...JSON.parse(localStorage.getItem('nodetv1')||'{}')}}catch(e){}
const save=()=>{try{localStorage.setItem('nodetv1',JSON.stringify(st))}catch(e){}TV.onsave?.(st)};
const TV=window.TV={};

/* ---- picture when there is no video: splash, static, messages ---- */
const spl=new Image;spl.src='img/splash.webp';
const nz=document.createElement('canvas');nz.width=160;nz.height=120;const nx=nz.getContext('2d'),nd=nx.createImageData(160,120);
function noise(a){const d=nd.data;for(let i=0;i<d.length;i+=4){d[i]=d[i+1]=d[i+2]=Math.random()*235;d[i+3]=255}nx.putImageData(nd,0,0);x.globalAlpha=a;x.drawImage(nz,0,0,W,H);x.globalAlpha=1}
function text(s,y,z){x.font=`700 ${z}px Outfit,sans-serif`;x.textAlign='center';x.fillStyle='#fff';x.fillText(s,W/2,y)}
let lf=0;function frame(n){requestAnimationFrame(frame);if(n-lf<(calm?500:45))return;
 const cover=state!='play'||n<until;tv.classList.toggle('play',on&&!cover);if(!cover&&on)return;lf=n;
 x.fillStyle='#0b0f0e';x.fillRect(0,0,W,H);
 if(!on)return;
 if(n<splash&&spl.naturalWidth){x.drawImage(spl,0,0,W,H);noise(.04);return}
 noise(state=='dead'?.5:.85);
 if(state=='dead'){x.fillStyle='#1238c4';x.fillRect(90,138,300,84);text('NO SIGNAL',178,34);text(skips<5?'Trying the next channel':'Pick another channel',206,17)}
 if(state=='load'&&n>until){x.fillStyle='#000b';x.fillRect(150,152,180,52);text('TUNING'+'.'.repeat(1+Math.floor(n/400)%3),187,26)}}
requestAnimationFrame(frame);
function osd(a,b=''){$('o1').textContent=a;$('o2').textContent=b;clearTimeout(osdT);osdT=setTimeout(()=>{$('o1').textContent=$('o2').textContent=''},3600)}

/* ---- short burst of static between channels ---- */
let ac,gain;function hiss(ms){if(!ac)try{ac=new(window.AudioContext||webkitAudioContext)();const b=ac.createBuffer(1,ac.sampleRate,ac.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=ac.createBufferSource();s.buffer=b;s.loop=true;gain=ac.createGain();gain.gain.value=0;s.connect(gain).connect(ac.destination);s.start()}catch(e){return}
 ac.resume?.().catch(()=>{});const t=ac.currentTime;gain.gain.cancelScheduledValues(t);gain.gain.setValueAtTime(ms?st.vol/10*.1:0,t);gain.gain.setValueAtTime(0,t+ms/1000)}

/* ---- playing a channel ---- */
function stop(){clearTimeout(wait);clearTimeout(skip);if(hls){hls.destroy();hls=null}vd.removeAttribute('src');vd.load()}
function dead(my){if(my!=cur||state=='dead'||!on)return;state='dead';stop();if(++skips<=5)skip=setTimeout(()=>step(1,true),4000);ui()}
function tune(i,d=0,auto=false){if(!C[i])return;if(!auto)skips=0;stop();cur=i;on=true;state='load';until=now()+(calm?0:420);rot+=d*30||0;const c=C[i],my=i;st.id=c.id;hiss(420);ui();save();
 osd('CH '+c.n+'\n'+c.name,land[c.country]||c.country);sound();
 wait=setTimeout(()=>dead(my),18000);
 if(window.Hls&&Hls.isSupported()){let fixed=0;hls=new Hls({maxBufferLength:20,manifestLoadingMaxRetry:1,levelLoadingMaxRetry:2,capLevelToPlayerSize:true});const h=hls;
  h.on(Hls.Events.ERROR,(e,x)=>{if(!x.fatal||h!=hls)return;if(x.type==Hls.ErrorTypes.MEDIA_ERROR&&!fixed++)h.recoverMediaError();else dead(my)});
  h.on(Hls.Events.MANIFEST_PARSED,()=>play());h.loadSource(c.url);h.attachMedia(vd)}
 else if(vd.canPlayType('application/vnd.apple.mpegurl')){vd.src=c.url;play()}
 else dead(my)}
function play(){vd.play().catch(e=>{if(e.name=='NotAllowedError'){vd.muted=true;vd.play().catch(()=>{});osd('','SOUND IS OFF, TURN THE VOLUME KNOB')}})}
vd.onplaying=()=>{if(!on||state=='dead')return;clearTimeout(wait);state='play';skips=0;ui()};
vd.onwaiting=()=>{if(state!='play')return;const my=cur;clearTimeout(wait);wait=setTimeout(()=>dead(my),20000)};
vd.ontimeupdate=()=>{if(state=='play')clearTimeout(wait)};
vd.onerror=()=>{if(!hls&&vd.getAttribute('src'))dead(cur)};
function step(d,auto){if(!C.length)return;if(!on)return power(true);const L=dial.length?dial:C.map((_,i)=>i),p=L.indexOf(cur);tune(L[p<0?0:(p+d+L.length)%L.length],d,auto)}
function sound(){vd.volume=st.vol/10;vd.muted=!st.vol}
function vol(d){if(!on)return;st.vol=Math.max(0,Math.min(10,st.vol+d));sound();ui();save();osd('','VOL '+'█'.repeat(st.vol)+'░'.repeat(10-st.vol))}
function power(v=!on){if(v){if(!C.length)return osd('','CHANNELS ARE STILL LOADING');let i=C.findIndex(c=>c.id==st.id);on=true;tune(i<0?dial[0]??0:i);until=now()+350;splash=now()+1700;until=splash}
 else{on=false;state='off';stop();hiss(0);sleepEnd=si=0;sl();ui()}}

/* ---- TV set ---- */
const fav=()=>C[cur]&&st.fav.includes(C[cur].id);
function ui(){$('kc').firstChild.style.setProperty('--r',rot+'deg');$('kv').firstChild.style.setProperty('--r',st.vol*27-135+'deg');tv.classList.toggle('on',on);tv.classList.toggle('off',!on);$('pw').setAttribute('aria-pressed',on);$('bf').setAttribute('aria-pressed',!!fav());$('bf').textContent=fav()?'Favorite saved':'Add favorite';cv.setAttribute('aria-label',on&&C[cur]?'TV tuned to '+C[cur].name:'TV is off')}
function knob(el,f){let a0=null,acc,mv;const an=e=>{const r=el.getBoundingClientRect();return Math.atan2(e.clientY-r.top-r.height/2,e.clientX-r.left-r.width/2)*57.3};
 el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);a0=an(e);acc=0;mv=false};
 el.onpointermove=e=>{if(a0==null)return;const d=((an(e)-a0+540)%360)-180;a0+=d;acc+=d;while(Math.abs(acc)>=30){const s=Math.sign(acc);acc-=s*30;mv=true;f(s)}};
 el.onpointerup=e=>{if(a0!=null&&!mv){const r=el.getBoundingClientRect();f(e.clientX<r.left+r.width/2?-1:1)}a0=null};el.onpointercancel=()=>a0=null;
 el.onclick=e=>{if(!e.detail)f(1)};let wt=0;el.addEventListener('wheel',e=>{e.preventDefault();if(now()-wt<150)return;wt=now();f(e.deltaY<0?1:-1)},{passive:false})}
knob($('kc'),d=>step(d));knob($('kv'),vol);$('pw').onclick=()=>power();
const setFav=id=>{if(!st.fav.includes(id)&&st.fav.length>=(TV.maxFav??500)){$('gd').close();return TV.favFull?.()}st.fav=st.fav.includes(id)?st.fav.filter(f=>f!=id):[...st.fav,id];save();ui()};
$('bf').onclick=()=>{if(!C[cur])return;setFav(C[cur].id);osd('',fav()?'FAVORITE SAVED':'FAVORITE REMOVED')};
const S=[0,15,30,60,90];function sl(){$('bs').textContent='Sleep timer: '+(sleepEnd?Math.ceil((sleepEnd-Date.now())/6e4)+' min':'off');$('bs').setAttribute('aria-pressed',!!sleepEnd)}
$('bs').onclick=()=>{if(!on)return;si=(si+1)%S.length;sleepEnd=S[si]?Date.now()+S[si]*6e4:0;sl();osd('',S[si]?'SLEEP '+S[si]+' MIN':'SLEEP OFF')};
setInterval(()=>{if(!sleepEnd)return;Date.now()>=sleepEnd?power(false):sl()},1000);
/* ---- full screen: the picture fills the page and big buttons appear, so no keyboard is needed ---- */
let idle;const big=()=>document.body.classList.contains('big');
function peek(){if(!big())return;document.body.classList.remove('calm');clearTimeout(idle);idle=setTimeout(()=>{if(!$('gd').open)document.body.classList.add('calm')},5000)}
function setBig(v){if(v==big())return;document.body.classList.toggle('big',v);$('big').hidden=!v;const d=document;if(v){d.documentElement.requestFullscreen?.().catch(()=>{});peek();$('big').firstChild.focus({preventScroll:true})}else{d.body.classList.remove('calm');if(d.fullscreenElement)d.exitFullscreen().catch(()=>{})}}
$('bx').onclick=()=>setBig(true);$('glass').ondblclick=()=>setBig(!big());
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)setBig(false)});
for(const e of['pointermove','pointerdown','keydown'])addEventListener(e,peek,{passive:true});
$('big').onclick=e=>({guide:()=>open(),'ch-':()=>step(-1),'ch+':()=>step(1),'vol-':()=>vol(-1),'vol+':()=>vol(1),exit:()=>setBig(false)})[e.target.dataset.b]?.();
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&on&&state=='play'&&vd.paused)play()});

/* ---- channel guide. The knob follows whatever is filtered here. ---- */
function find(){const q=$('q').value.trim().toLowerCase(),c=st.country,t=st.cat;return C.flatMap((r,i)=>(!q||r.key.includes(q))&&(!c||r.country==c)&&(t=='*'?st.fav.includes(r.id):t=='top'?r.top:!t||r.cat.includes(t))?[i]:[])}
function rows(L){return L.map(i=>{const r=C[i],f=st.fav.includes(r.id);return`<li class="${i==cur?'cur':''}"><button class="go" data-i="${i}"><b>${r.n}</b><span><strong>${esc(r.name)}</strong><span>${esc(land[r.country]||r.country)}, ${esc(r.cat.map(cap).join(', '))}</span></span></button><button class="st" data-f="${esc(r.id)}" aria-pressed="${f}" aria-label="Favorite ${esc(r.name)}"><svg viewBox="0 0 24 24"><path d="M12 3l2.800 5.800 6.200.900-4.500 4.400 1.100 6.300L12 17.400 6.400 20.400l1.100-6.300L3 9.700l6.200-.900z"/></svg></button></li>`}).join('')}
let L=[];function list(){L=find();if(!$('q').value.trim())dial=L;shown=100;$('cn').textContent=L.length.toLocaleString('en')+(L.length==1?' channel':' channels');draw();$('ls').scrollTop=0}
function draw(){$('ls').innerHTML=(rows(L.slice(0,shown))||`<li class="none">${st.cat=='*'?'No favorites here yet. Tap a star to save a channel.':'No channels match. Clear the search or filters.'}</li>`)+(L.length>shown?'<li class="more"><button id="mr">Show more</button></li>':'')}
$('ls').onclick=e=>{const g=e.target.closest('[data-i]'),f=e.target.closest('[data-f]');if(e.target.id=='mr'){const t=$('ls').scrollTop;shown+=200;draw();$('ls').scrollTop=t}else if(f){setFav(f.dataset.f);f.setAttribute('aria-pressed',st.fav.includes(f.dataset.f))}else if(g){$('gd').close();tune(+g.dataset.i)}};
let qt;$('q').oninput=()=>{clearTimeout(qt);qt=setTimeout(list,120)};
$('fc').onchange=e=>{st.country=e.target.value;save();list()};$('ft').onchange=e=>{st.cat=e.target.value;save();list()};
const open=()=>{list();$('gd').showModal()};$('bg').onclick=open;$('gx').onclick=()=>$('gd').close();
$('gd').onclick=e=>{if(e.target==$('gd')&&e.clientX<$('gd').getBoundingClientRect().left)$('gd').close()};
addEventListener('keydown',e=>{if(document.querySelector('dialog[open]')||document.body.dataset.view!='tv'||e.ctrlKey||e.metaKey||e.altKey)return;const a={ArrowUp:()=>step(1),ArrowDown:()=>step(-1),ArrowRight:()=>vol(1),ArrowLeft:()=>vol(-1),g:open,p:()=>power(),f:()=>setBig(!big()),h:()=>TV.home?.()}[e.key.length==1?e.key.toLowerCase():e.key];if(e.key.startsWith('Arrow')&&big()&&/^Arrow(Left|Right)$/.test(e.key)&&document.activeElement?.parentNode==$('big')){const B=[...$('big').children],n=B[(B.indexOf(document.activeElement)+(e.key=='ArrowRight'?1:-1)+B.length)%B.length];n.focus();return}if(a){e.preventDefault();a()}});

/* ---- loading. account.js calls this once we know who is watching ---- */
ui();$('bg').disabled=true;
TV.load=async(hidden=[],top=[])=>{const r=await fetch('data/channels.json',{cache:'no-cache'});if(!r.ok)throw Error('channels');const d=await r.json(),H=new Set(hidden),T=new Set(top);land=d.countries;TV.land=land;TV.all=d.channels;
 const nm=c=>land[c]||c;C=d.channels.filter(c=>!H.has(c.id)&&(/^https:\/\//.test(c.url)||location.hostname=='localhost')).sort((a,b)=>(b.country=='PH')-(a.country=='PH')||nm(a.country).localeCompare(nm(b.country))||a.name.localeCompare(b.name)).map((c,i)=>({...c,n:i+1,top:T.has(c.id),key:(c.name+' '+nm(c.country)).toLowerCase()}));TV.C=C;
 const cs=TV.countries=[...new Set(C.map(c=>c.country))].sort((a,b)=>nm(a).localeCompare(nm(b))),ts=TV.cats=[...new Set(C.flatMap(c=>c.cat))].sort();
 $('fc').innerHTML='<option value="">All countries</option>'+cs.map(c=>`<option value="${esc(c)}">${esc(nm(c))}</option>`).join('');
 $('ft').innerHTML='<option value="">All categories</option><option value="*">Favorites</option>'+(top.length?'<option value="top">Featured</option>':'')+ts.map(c=>`<option value="${esc(c)}">${esc(cap(c))}</option>`).join('');
 TV.filter(st.country,st.cat);$('bg').disabled=false;$('hint').textContent='Press Power to turn on the TV'};
TV.filter=(c='',t='')=>{st.country=TV.countries.includes(c)?c:'';st.cat=t=='*'||TV.cats.includes(t)||(t=='top'&&C.some(c=>c.top))?t:'';$('q').value='';$('fc').value=st.country;$('ft').value=st.cat;dial=find();save();return dial};
Object.assign(TV,{esc,cap,osd,power,tune,setBig,st,peekGuide:open,ui,isOn:()=>on,big,
 use:p=>{for(const k in p)if(p[k]!=null)st[k]=p[k];ui()},
 playing:()=>on&&state=='play'&&!vd.paused&&C[cur]?C[cur].id:'',current:()=>C[cur],index:id=>C.findIndex(c=>c.id==id)});
}
