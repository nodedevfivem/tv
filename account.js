/* NODE TV accounts: sign in, home dashboard, watch time, Supporter, reports */
{
const LIVE='https://node-tv.nodedevelopmentfivem.workers.dev',$=i=>document.getElementById(i),{esc,cap}=TV,B=document.body;
let me=null,openMode=false,skew=0;const ACC=TV.acc={};
const api=ACC.api=async(path,body)=>{let r;try{r=await fetch('/api'+path,body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})}catch{throw Error('No connection. Check your internet and try again.')}
 const d=await r.json().catch(()=>({error:'Something went wrong. Please try again.'}));if(!r.ok){if(r.status==401&&me&&path!='/login')out('You have been signed out. Please sign in again.');throw Error(d.error)}return d};
/* The password never leaves the browser: only this stretched key is sent. */
const key=ACC.key=async(email,pw)=>{const e=new TextEncoder(),k=await crypto.subtle.importKey('raw',e.encode(pw.normalize('NFKC')),'PBKDF2',false,['deriveBits']);return[...new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:e.encode('node-tv:'+email.trim().toLowerCase()),iterations:300000},k,256))].map(x=>x.toString(16).padStart(2,'0')).join('')};
const T=()=>Math.floor(Date.now()/1000)+skew,F=ACC.F=s=>{s=Math.round(s);const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h?`${h}h ${m}m`:m?`${m}m ${s%60}s`:`${s}s`},date=ACC.date=t=>new Date(t*1000).toLocaleDateString('en',{month:'short',day:'numeric',year:'numeric'});
const left=ACC.left=u=>u==-1?'Unlimited':u>T()?(d=>d<1?'Less than a day left':`${Math.ceil(d)} day${Math.ceil(d)==1?'':'s'} left`)((u-T())/86400):'None';
const sup=()=>me&&(me.user.until==-1||me.user.until>T());

B.insertAdjacentHTML('beforeend',`
<dialog class="card" id="si" aria-labelledby="sh"><div class="hd"><img class="lg" src="img/logo.webp" alt="NODE TV" width="520" height="470"><h2 id="sh">Sign in to watch</h2></div>
<div class="sw" role="tablist"><button role="tab" id="t1" aria-selected="true">Sign in</button><button role="tab" id="t2" aria-selected="false">Create account</button></div>
<form id="sf" novalidate><label id="ln" hidden>Display name<input id="nm" name="nickname" autocomplete="nickname" maxlength="40"></label>
<label>Email<input id="em" name="email" type="email" autocomplete="username" placeholder="you@example.com"></label>
<label>Password<input id="p1" name="password" type="password" autocomplete="current-password"></label>
<label id="lp" hidden>Repeat password<input id="p2" type="password" autocomplete="new-password"></label>
<label class="ck" id="lc" hidden><input id="ok" type="checkbox"><span>I understand NODE TV records which channels I watch and for how long, and admins can see it. Records are deleted after 90 days.</span></label>
<p class="msg" id="ms" role="alert" hidden></p><button class="go2" id="sb">Sign in</button><button class="lk" type="button" id="fg">Forgot your password?</button></form></dialog>
<dialog class="card" id="pd" aria-labelledby="ph"><div class="hd"><h2 id="ph">Change password</h2></div><form id="pf" novalidate><input type="text" name="email" id="pe" autocomplete="username" hidden>
<label>Current or temporary password<input id="po" type="password" autocomplete="current-password"></label><label>New password<input id="pn" type="password" autocomplete="new-password"></label><label>Repeat new password<input id="pr" type="password" autocomplete="new-password"></label>
<p class="msg" id="pm" role="alert" hidden></p><button class="go2">Save new password</button><button class="lk" type="button" id="px">Cancel</button></form></dialog>
<dialog class="card" id="cd" aria-labelledby="ct"><div class="hd"><div><h2 id="ct"></h2><button data-close>Close</button></div></div><div class="in2" id="cb"></div></dialog>`);

/* ---- sign in ---- */
let mode=0;const say=(m,i='ms')=>{$(i).hidden=!m;$(i).textContent=m||''};
function form(m){mode=m;['ln','lp','lc'].forEach(i=>$(i).hidden=!m);$('fg').hidden=!!m;$('t1').setAttribute('aria-selected',!m);$('t2').setAttribute('aria-selected',!!m);$('sh').textContent=m?'Get your TV account':'Sign in to watch';$('sb').textContent=m?'Create account':'Sign in';$('p1').autocomplete=m?'new-password':'current-password';say()}
$('t1').onclick=()=>form(0);$('t2').onclick=()=>form(1);$('si').oncancel=e=>e.preventDefault();
$('fg').onclick=()=>say('Message an admin. They will give you a temporary password, and you choose a new one when you sign in.');
$('sf').onsubmit=async e=>{e.preventDefault();const v=i=>$(i).value;if(mode&&v('nm').trim().length<2)return say('Enter a display name.');if(!/^\S+@\S+\.\S+$/.test(v('em').trim()))return say('Enter a valid email address.');if(v('p1').length<8)return say(mode?'Use a password with at least 8 characters.':'Wrong email or password.');if(mode&&v('p1')!=v('p2'))return say('The two passwords do not match.');if(mode&&!$('ok').checked)return say('Tick the box about watch time to continue.');
 const b=$('sb');b.disabled=true;say();try{const k=await key(v('em'),v('p1')),fresh=mode;const d=await api(fresh?'/signup':'/login',{email:v('em'),name:v('nm'),key:k,agree:$('ok').checked});$('sf').reset();$('si').close();await enter(d);if(fresh&&sup())welcome()}catch(x){say(x.message)}b.disabled=false};
function out(msg){me=null;flush=()=>{};TV.power(false);TV.setBig(false);document.querySelectorAll('dialog[open]').forEach(d=>d.close());if($('ad'))$('ad').hidden=true;$('home').hidden=true;B.dataset.view='wait';look();form(0);$('si').showModal();if(msg)say(msg)}
async function leave(){await flush(true);await api('/logout',{}).catch(()=>{});out()}

/* ---- after sign in ---- */
async function enter(d){me=d;skew=d.now-Math.floor(Date.now()/1000);ACC.me=d;flush=realFlush;TV.maxFav=sup()?500:d.freeFavs;const p=d.user.prefs;prefsReady=false;TV.use({fav:p.fav||[],id:p.id||'',vol:p.vol??6,country:p.country||'',cat:p.cat||''});look();
 if(d.user.must){$('px').hidden=true;$('pe').value=d.user.email;$('ph').textContent='Choose a new password';$('pd').showModal();return}
 $('br').hidden=false;await TV.load(d.hidden,d.top).catch(()=>{});prefsReady=true;home();ended()}
function look(){const p=me?.user.prefs||{},s=sup();B.dataset.room=s?p.room||'':'';B.dataset.set=s?p.set||'':'';B.dataset.pic=s?p.pic||'':''}
let prefsReady=false,pt,lastP='';TV.onsave=st=>{if(openMode||!me||!prefsReady)return;clearTimeout(pt);pt=setTimeout(push,1500)};
async function push(){if(!me)return;const s=TV.st,p=me.user.prefs,b={fav:s.fav,id:s.id,vol:s.vol,country:s.country,cat:s.cat,room:p.room,set:p.set,pic:p.pic},j=JSON.stringify(b);if(j==lastP)return;lastP=j;me.user.prefs=b;await api('/prefs',b).catch(()=>{lastP=''})}

/* ---- watch time: counts only seconds when video is really playing ---- */
let vid=null,vch='',acc=0,busy=false;
async function realFlush(end){if(!vch||(busy&&!end))return;const c=vch,s=acc,v=vid;acc=0;if(end){vch='';vid=null}
 busy=true;try{const d=await api('/ping',{v,c,s});if(vch==c&&!end)vid=d.v}catch(e){if(me&&!end)acc+=s;if(/removed|sign in/i.test(e.message)&&me)out(e.message)}busy=false}
let flush=realFlush;
setInterval(()=>{if(!me||openMode)return;const p=TV.playing();if(p&&p!=vch){if(vch)flush(true);vch=p;vid=null;acc=0;flush()}else if(p){acc++;if(acc>=60)flush()}else if(vch&&!TV.isOn())flush(true)},1000);
addEventListener('pagehide',()=>{if(me&&vch&&acc)navigator.sendBeacon('/api/ping',new Blob([JSON.stringify({v:vid,c:vch,s:acc})],{type:'application/json'}));acc=0});

/* ---- home dashboard ---- */
const tile=(i,sub)=>{const c=TV.C[i];return`<button data-ch="${i}"><strong>${esc(c.name)}</strong><span>${esc(sub||TV.land[c.country]||c.country)}</span></button>`};
function home(){TV.power(false);TV.setBig(false);const C=TV.C||[],u=me?.user,last=TV.index(TV.st.id),favs=TV.st.fav.map(TV.index).filter(i=>i>=0),top=C.flatMap((c,i)=>c.top?[i]:[]),n={},k={};C.forEach(c=>{n[c.country]=(n[c.country]||0)+1;c.cat.forEach(t=>k[t]=(k[t]||0)+1)});
 const big=o=>Object.entries(o).sort((a,b)=>b[1]-a[1]),nice=x=>x.toLocaleString('en');
 $('home').innerHTML=`<div class="hbar"><img src="img/logo.webp" alt="NODE TV" width="520" height="470">${u?`${u.role!='viewer'?'<button class="gold" data-a="admin">Admin panel</button>':''}<button data-a="sup">${sup()?'Supporter':'Become a Supporter'}</button><button data-a="acc">My account</button>`:''}</div>
<div class="hin"><div class="hero"><div><h2>${u?`Welcome, ${esc(u.name)}`:'Welcome to NODE TV'}</h2><p>${C.length?`${nice(C.length)} channels from ${Object.keys(n).length} countries.${me?.week>59?` You watched ${F(me.week)} this week.`:''}`:'The channel list could not load. Refresh the page to try again.'}</p>
<div class="acts">${last>=0?`<button class="b o" data-ch="${last}">Continue with ${esc(C[last].name)}</button>`:''}<button class="b ${last<0?'o':''}" data-a="tv">Open the TV</button><button class="b" data-a="guide">Channel guide</button></div></div><img src="img/logo.webp" alt="" width="520" height="470"></div>
<form class="hfind" id="hf"><input id="hq" type="search" placeholder="Find a channel or country" aria-label="Find a channel or country"><button class="hb gold">Search</button></form>
<h3>Your favorites</h3>${favs.length?`<div class="tiles">${favs.slice(0,24).map(i=>tile(i)).join('')}</div>`:'<p>None yet. Tap the star beside a channel in the guide to keep it here.</p>'}
${top.length?`<h3>Featured</h3><div class="tiles">${top.slice(0,24).map(i=>tile(i)).join('')}</div>`:''}
<h3>Browse by type</h3><div class="tiles c">${big(k).slice(0,16).map(([t,c])=>`<button data-t="${esc(t)}"><strong>${esc(cap(t))}</strong><span>${nice(c)} channels</span></button>`).join('')}</div>
<h3>Browse by country</h3><div class="tiles">${big(n).sort((a,b)=>(b[0]=='PH')-(a[0]=='PH')).slice(0,24).map(([c,x])=>`<button data-c="${esc(c)}"><strong>${esc(TV.land[c]||c)}</strong><span>${nice(x)} channel${x==1?'':'s'}</span></button>`).join('')}</div></div>`;
 $('hf').onsubmit=e=>{e.preventDefault();const q=$('hq').value;show();TV.filter();$('q').value=q;TV.peekGuide()};B.dataset.view='home';$('home').hidden=false;$('home').scrollTop=0}
TV.home=home;$('bh').onclick=home;
function show(){B.dataset.view='tv';$('home').hidden=true}
$('home').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.ch){show();const i=+d.ch;TV.filter();TV.power(true);TV.tune(i)}else if(d.t||d.c){show();const L=TV.filter(d.c,d.t);TV.power(true);if(!L.includes(TV.index(TV.st.id)))TV.tune(L[0]);TV.peekGuide()}
 else if(d.a=='tv'){show();TV.power(true)}else if(d.a=='guide'){show();TV.peekGuide()}else if(d.a=='sup')support();else if(d.a=='acc')account();else if(d.a=='admin')adminPanel()};
async function adminPanel(){if(!ACC.openAdmin)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='admin.js';s.onload=ok;s.onerror=no;B.append(s)});ACC.openAdmin()}

/* ---- cards ---- */
function card(t,h){$('ct').textContent=t;$('cb').innerHTML=h;if(!$('cd').open)$('cd').showModal();$('cd').scrollTop=0}
document.addEventListener('click',e=>{if(e.target.matches('[data-close]'))e.target.closest('dialog').close()});
const LOOK={room:['Room',[['','Teal'],['sunset','Sunset'],['midnight','Midnight blue'],['plum','Plum'],['forest','Forest']]],set:['TV set',[['','Walnut wood'],['red','Red'],['white','Cream white'],['black','Black'],['mint','Mint']]],pic:['Picture',[['','Full color'],['bw','Black and white'],['sepia','Old film'],['green','Green screen']]]};
const perks=()=>`<ul class="perks"><li>5 room colors and 5 TV sets</li><li>Black and white, old film and green screen picture</li><li>Up to 500 favorites instead of ${me.freeFavs}</li><li>Supporter badge on your account</li></ul>`;
function welcome(){card('Welcome to NODE TV',`<p>You have Supporter extras free for ${me.offer.trial} days:</p>${perks()}<p>After that they cost ₱${me.offer.price} for ${me.offer.days} days, only if you want them. <b>The channels stay free.</b></p><button class="go2" data-close>Start watching</button>`)}
function ended(){const u=me.user;if(sup()||!u.plan||u.pay?.status=='pending')return;let k='tv-ended-'+u.until;try{if(localStorage.getItem(k))return;localStorage.setItem(k,1)}catch{}support(true)}
async function support(over){const u=me.user;if(u.until==-1)return card('Supporter',`<p>You have unlimited Supporter time. Thank you!</p>${perks()}<p>Change your room, TV set and picture in <b>My account</b>.</p>`);
 card(over?(u.plan=='trial'?'Your free trial is over':'Your Supporter time is over'):'Supporter','<p>Loading</p>');let p;try{p=await api('/plan')}catch(e){return $('cb').innerHTML=`<p class="msg">${esc(e.message)}</p>`}
 const wait=u.pay?.status=='pending';
 $('cb').innerHTML=`${over?`<p>You can keep watching every channel for free. To keep the extras, support NODE TV:</p>`:sup()?`<p>Supporter time: <b>${left(u.until)}</b>, until ${date(u.until)}.</p>`:'<p>All channels are free. Supporters get extras:</p>'}${perks()}
${u.pay?.status=='rejected'&&!wait?`<p class="msg">Your last payment (${esc(u.pay.ref)}) could not be confirmed. Check the reference number or message an admin.</p>`:''}
${wait?`<p class="msg">Payment ${esc(u.pay.ref)} is waiting for approval. Your extras start once the owner confirms it.</p>`:p.qr?`<hr><p><span class="price">₱${p.price}</span> for ${p.days} days</p><p>1. Scan this QR with GCash, Maya or your bank app, and send exactly ₱${p.price}.</p><img class="qr" src="${esc(p.qr)}" alt="InstaPay payment QR code"><a class="lk" download="NODE-TV-payment-QR.png" href="${esc(p.qr)}">On this phone? Save the QR, then upload it in your bank app</a><p>2. Type the reference number from your receipt:</p><input id="rf" aria-label="Reference number" autocomplete="off" style="min-height:48px;border:1px solid #a77a3f;border-radius:9px;padding:0 12px;background:#fffaf0;color:#2b1710;font-size:16px"><p class="msg" id="re" hidden role="alert"></p><button class="go2" id="rs">Send for approval</button>${p.note?`<p>${esc(p.note)}</p>`:''}`:'<p class="msg">Payments are not open yet. Check back soon.</p>'}<button class="lk" data-close>${over?'Keep watching free':'Close'}</button>`;
 if($('rs'))$('rs').onclick=async()=>{$('rs').disabled=true;try{const ref=$('rf').value;await api('/pay',{ref});u.pay={ref,status:'pending'};support()}catch(e){say(e.message,'re');$('rs').disabled=false}}}
TV.favFull=()=>{card('Favorites are full',`<p>Free accounts can save ${me.freeFavs} favorites. Remove one, or become a Supporter to save up to 500.</p><button class="go2" id="fs">See Supporter</button>`);$('fs').onclick=()=>support()};
function account(){const u=me.user,s=sup();card('My account',`<p><b>${esc(u.name)}</b> ${u.role!='viewer'?`<span class="pill y">${cap(u.role)}</span>`:''} ${s?'<span class="pill">Supporter</span>':''}<br>${esc(u.email)}</p><p>Supporter time: <b>${left(u.until)}</b>${u.plan=='trial'&&s?' (free trial)':''}</p><hr><h3>Your look</h3>${s?'':'<p>These are Supporter extras.</p>'}
${Object.entries(LOOK).map(([k,[t,o]])=>`<label>${t}<select data-l="${k}" id="lk-${k}" ${s?'':'disabled'}>${o.map(([v,n])=>`<option value="${v}" ${(u.prefs[k]||'')==v?'selected':''}>${n}</option>`).join('')}</select></label>`).join('')}<hr><div class="acts"><button class="b" id="cp">Change password</button><button class="b r" id="so">Sign out</button></div>
${me.noOwner?'<hr><h3>Owner setup</h3><p>This site has no owner yet. Enter the setup code you saved on GitHub.</p><label>Setup code<input id="oc" type="password" autocomplete="off"></label><p class="msg" id="om" hidden role="alert"></p><button class="go2" id="ob">Make me the owner</button>':''}`);
 $('cb').querySelectorAll('[data-l]').forEach(x=>x.onchange=()=>{u.prefs={...u.prefs,[x.dataset.l]:x.value};look();push()});
 $('so').onclick=leave;$('cp').onclick=()=>{$('cd').close();$('px').hidden=false;$('pe').value=u.email;$('ph').textContent='Change password';say('','pm');$('pd').showModal()};
 if($('ob'))$('ob').onclick=async()=>{try{await api('/owner',{code:$('oc').value});$('cd').close();await boot()}catch(e){say(e.message,'om')}}}
$('px').onclick=()=>$('pd').close();$('pd').oncancel=e=>{if(me?.user.must)e.preventDefault()};
$('pf').onsubmit=async e=>{e.preventDefault();const n=$('pn').value,m=me.user.email;if(n.length<8)return say('Use a password with at least 8 characters.','pm');if(n!=$('pr').value)return say('The two new passwords do not match.','pm');try{await api('/password',{old:await key(m,$('po').value),key:await key(m,n)});$('pf').reset();$('pd').close();say('','pm');if(me.user.must)await boot();else TV.osd('','PASSWORD CHANGED')}catch(x){say(x.message,'pm')}};
$('br').onclick=()=>{const c=TV.current();if(!c)return;card('Report '+c.name,`<p>What is wrong?</p>${['No picture','Keeps stopping','Wrong channel','Should not be on NODE TV'].map(w=>`<button class="b" data-w="${w}">${w}</button>`).join('')}<p class="msg" id="rm" hidden role="alert"></p>`);$('cb').querySelectorAll('[data-w]').forEach(b=>b.onclick=async()=>{try{await api('/report',{c:c.id,why:b.dataset.w});$('cb').innerHTML='<p>Thank you. An admin will check this channel.</p><button class="go2" data-close>Back to the TV</button>'}catch(e){say(e.message,'rm')}})};

/* ---- start ---- */
async function boot(){const d=await api('/boot');if(d.user)await enter(d);else out()}
B.dataset.view='wait';
(async()=>{if(location.hostname.endsWith('github.io')){try{const r=await fetch(LIVE+'/api/health',{signal:AbortSignal.timeout(5000)});if((await r.json()).ok)return location.replace(LIVE)}catch{}
  openMode=true;await TV.load().catch(()=>{});return home()}
 try{await boot()}catch(e){$('hint').textContent=e.message;$('hint').textContent+=' Refresh to try again.'}})();
}
