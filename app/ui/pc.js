// The PC version's sign-in page and Bungie gear sync. tools/build_site.py puts this at the top of app.js, whose helpers it uses once the page is up.
const PC=(()=>{const H=self.pcHost;let st={},msg='',err='',hash=null,edit=false;
 const seen=()=>store.get('pc-seen',false),who=()=>store.get('pc-who',null);
 // Saving a file uses the browser's own download, since this isn't running inside Claude
 self.claude={use:async n=>n==='downloads'?{save:async r=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([r.data],{type:'text/plain'}));a.download=r.filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}}:null};

 // Turn Bungie's item numbers into the same short strings the DIM import saves
 function convert(items,h){const w=[],a=[],g=[];let miss=0;
  for(const i of items){const c=h.i[i.h];if(c==null)continue;
   if((c&7)<3){const x=WH[h.w[i.h]];if(!x){miss++;continue}const s=new Set(i.plugs.map(p=>h.p[p]).filter(Boolean));
    w.push(x.h+'~'+(x.x?'':x.p.map(c=>c.filter(k=>s.has(low(P(k).n))).join('.')).join('/'))+'~'+(i.locked?'L':'')+(i.crafted?'C':''));g.push([i.id,w[w.length-1]])}
   else{const x=h.a[i.h];if(x)a.push(x)}}
  return{w:w.sort(),a:[...new Set(a)].sort(),g,miss}}
 // hashes.json keeps numbers as text; the library stores some armour numbers as numbers
 const fix=l=>{const m={};D.exotics.forEach(x=>m[x.h]=x.h);D.sets.forEach(s=>s.p.forEach(p=>m[p.h]=p.h));return l.map(x=>m[x]).filter(x=>x!=null)};
 let was2='';
 async function take(g,quiet){hash=hash||await(await fetch('hashes.json')).json();const r=convert(g.items,hash),key=g.name+r.w.join()+'|'+r.a.join();
  drops(g,r);strip2();if(quiet&&key===was2){store.set('pc-who',{n:g.name,at:g.at});return false}was2=key;
  putInv({t:'w',l:r.w});putInv({t:'a',l:fix(r.a)});store.set('pc-who',{n:g.name,at:g.at});
  msg=`${r.w.length.toLocaleString()} guns and ${r.a.length.toLocaleString()} different exotic or set armour pieces brought in.${r.miss?` ${r.miss.toLocaleString()} guns aren’t in this library, so they’re left out.`:''}`;return true}

 // never redraw between the press and release of a click, or the click is lost
 let down=0;addEventListener('pointerdown',()=>down=Date.now(),true);['pointerup','pointercancel'].forEach(n=>addEventListener(n,()=>setTimeout(()=>down=0),true));
 const up1=async()=>{while(down&&Date.now()-down<3000)await new Promise(r=>setTimeout(r,30))};
 async function set(s){if(!s)return;const{gear:g,error,quiet,ended,tick,...rest}=s,j0=st.job;st=rest;if(error)err=error;else if(g||st.busy||st.waiting)err='';let ch=true;
  if(g){await up;try{ch=await take(g,quiet)}catch(e){if(!quiet)err='Your gear arrived but couldn’t be read. Try updating again.'}}
  if(ended){msg='';err='Your Bungie sign-in ran out, so live updates have stopped. Sign in again to carry on.';toast('Bungie sign-in ran out. Sign in again for live updates')}
  if(st.job!==j0&&E?.sent&&showing())draw();else if(st.job?.phase==='done'&&j0&&j0.phase!=='done')toast(st.job.failed||st.job.problems.length?'Your build needs a look. Press Equip to check it':'Your build is on');
  if(quiet){if(cur()==='signin'){head();const l=document.querySelector('#pclast');if(l)l.outerHTML=last();return}if(!ch||document.activeElement?.matches('input,textarea,select'))return head()}
  if(tick)return head()
  head();if(ready&&(cur()==='signin'||cur()==='gear'||g&&/^(farm|builds|weapons)$/.test(cur()))){await up1();const y=scrollY;redraw();scrollTo(0,y)}}
 const head=()=>{const a=document.querySelector('#acct');a.textContent=st.signedIn?who()?.n||'Signed in':who()?'Sign in again':'Sign in';cur()==='signin'?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');
  let u=document.querySelector('#upd');if(st.update&&!u){u=document.createElement('div');u.id='upd';u.setAttribute('role','status');u.innerHTML=`<span>Version ${esc(st.update)} is ready.</span><button class="go" data-pc="restart">Restart to update</button>`;document.querySelector('header').after(u)}};
 const note=()=>(err?`<p class="pcerr" role="alert">${esc(err)}</p>`:'')+(msg&&!err?`<p class="pcok" role="status">${esc(msg)}</p>`:'');
 const last=()=>who()?`<p class="help" id="pclast">${st.signedIn?'<b class="pcok">Live.</b> New drops show up here within about a minute. ':''}Last updated ${new Date(who().at).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})} from ${esc(who().n)}’s account.</p>`:'';
 const acts=()=>st.busy?'<p role="status"><b>Fetching your guns and armour from Bungie…</b></p>':
  st.signedIn?'<div class="acts"><button class="go" data-pc="sync">Update my gear</button><button data-pc="seegear">See what I own</button><button data-pc="out">Sign out</button></div>':
  st.waiting?'<p role="status"><b>Finish signing in on the Bungie page in your browser.</b> When it asks to open D2 Mainframe, allow it.</p><div class="acts"><button data-pc="in">Open the page again</button></div>':
  '<div class="acts"><button class="go" data-pc="in">Sign in with Bungie</button></div>';
 const setup=()=>`<p class="big">This copy isn’t registered with Bungie yet.</p><p>Bungie gives each app its own key. Create an app on <a href="https://www.bungie.net/en/Application" target="_blank" rel="noopener">Bungie’s application page</a> with OAuth Client Type set to Public and this Redirect URL:</p><p><code>d2mainframe://signin</code></p><form id="pckeys"><label>API Key<input name="apiKey" autocomplete="off" spellcheck="false" required></label><label>OAuth client_id<input name="clientId" inputmode="numeric" autocomplete="off" required></label><div class="acts"><button class="go">Save</button></div></form>`;
 function page(){const on=st.signedIn,need=!st.ready||edit;document.querySelector('#main').innerHTML=`<div class="si"><div><h2>${on?`Signed in as ${esc(who()?.n||'Guardian')}`:'Sign in with Bungie'}</h2>${note()}${need?setup():`<p class="big">${on?'Your guns and armour are in the app. Update after a play session to bring in new drops.':'Bring in every gun and armour piece you own, then see what to keep, what to dismantle and what to farm next.'}</p>${acts()}${last()}${st.builtIn?'':'<p><button class="txt" data-pc="edit">Change the Bungie key</button></p>'}`}${on||who()?'':'<div class="acts"><button data-pc="skip">Use it without signing in</button></div>'}</div>
  <aside><h3>What signing in does</h3><ul><li>You sign in on Bungie’s own website, with Steam, PlayStation, Xbox or whichever account you play on. This app never sees your password.</li><li>It reads your vault, characters and gear. It only moves, equips or changes anything when you press Equip on a build, and it can’t dismantle or delete anything.</li><li>Your gear list stays on this PC.</li><li>While the app is open, it checks for new drops every minute. Bungie’s permission lasts about an hour, then you sign in again to carry on.</li></ul><p class="help">Version ${esc(st.version)}. New versions arrive by themselves.</p></aside></div>`;head()}
 const panel=n=>newL()+`<div class="pan"><h3>${n?'Update from Bungie':'Bring in your guns and armour'}</h3>${note()}${st.ready?acts()+last():'<div class="acts"><button class="go" data-pc="go">Set up Bungie sign-in</button></div>'}</div>`;

 const does={async in(){err='';msg='';await set(await H.signIn())},async sync(){err='';msg='';await set(await H.sync())},async out(){msg='';await set(await H.signOut());redraw()},
  skip(){store.set('pc-seen',true);location.hash='weapons'},seegear(){S.gv='own';location.hash='gear'},go(){document.querySelector('#over').hidden=true;location.hash='signin'},edit(){edit=true;page()},restart(){H.restart()},equip(b){openE(b.dataset.k,b.dataset.v)},wear,shut(){document.querySelector('#over').hidden=true},again(){const o=E;E={b:o.b,pick:{},opt:o.opt};const m=E;draw();H.inventory().then(async s=>{hash=hash||await(await fetch('hashes.json')).json();maps();const{inventory,error,...rest}=s;st=rest;if(error)m.err=error;else m.inv=inventory;if(E===m&&showing())draw()})},async stop(){st=await H.stopEquip()},hush(){fresh.forEach(f=>f.hid=1);strip2()}};
 document.addEventListener('click',e=>{const b=e.target.closest('[data-pc]');if(b)does[b.dataset.pc]?.(b)});
 document.addEventListener('change',e=>{const d=e.target.dataset;if(d.eqo)E.opt[d.eqo]=e.target.checked;else if(d.eq==='char'){E.char=e.target.value;E.pick={};draw()}else if(d.eq){E.pick[d.eq]=e.target.value;draw()}});
 document.addEventListener('submit',async e=>{if(e.target.id!=='pckeys')return;e.preventDefault();const f=new FormData(e.target),s=await H.setKeys({apiKey:f.get('apiKey'),clientId:f.get('clientId')});if(s.error){const p=document.createElement('p');p.className='pcerr';p.setAttribute('role','alert');p.textContent=s.error;e.target.querySelector('.pcerr')?.remove();e.target.prepend(p);return}edit=false;err='';await set(s)});
 addEventListener('hashchange',()=>setTimeout(head));
 // ---- Equip a build: choose the pieces, show them, then hand the list to Bungie
 let E=null; // the open equip window: the build, what you own, and your own picks
 const eq=(k,v)=>`<button data-pc="equip" data-k="${k}" data-v="${esc(v)}">Equip</button>`;
 const maps=()=>{const h=hash;if(h.set)return;h.set={};D.sets.forEach(s=>s.p.forEach(p=>h.set[p.h]=s.n));h.exo={};D.exotics.forEach(x=>h.exo[x.h]=x)};
 const setOf=i=>hash.set[hash.a[i.h]],exoOf=i=>hash.exo[hash.a[i.h]],nameOf=i=>hash.n[i.h]||'Unknown';
 function rollOf(w,i,q){const s=new Set(i.plugs.map(p=>hash.p[p]).filter(Boolean)),sel={};if(w.x)return{s:0,names:[]};
  w.p.forEach((c,k)=>{const l=c.filter(x=>s.has(low(P(x).n)));if(l.length)sel[k]=l.sort((a,b)=>grade(w,q,k,b)-grade(w,q,k,a))[0]});
  return{s:points(w,q,sel)??0,names:tcols(w).map(k=>sel[k]).filter(x=>x!=null).map(x=>P(x).n)}}
 function plan(){const b=E.b,I=E.inv.items,cn=CLS.indexOf(b.c),mineC=E.inv.chars.filter(c=>c.c===cn);if(!mineC.length)return null;E.char=E.char&&mineC.some(c=>c.id===E.char)?E.char:mineC[0].id;
  const on=s=>I.find(i=>i.slot===s&&i.loc===E.char&&i.eq),R=[],wt={};[...(b.pr||ord(b.q).slice(0,3).join(''))].forEach((x,i)=>wt[x]=3-i);
  const near=i=>i.loc===E.char?.3+(i.eq?.2:0):0,gun=i=>WH[hash.w[i.h]],roll=i=>{const w=gun(i);return w?rollOf(w,i,b.q).s:0};
  for(let s=0;s<3;s++){const w=WH[b.w[s]],nm=w&&low(strip(w.n)),own=w?I.filter(i=>{const g=gun(i);return i.slot===s&&(g===w||g&&low(strip(g.n))===nm)}).sort((x,y)=>roll(y)+near(y)-roll(x)-near(x)):[];
   R.push({s,want:w?.n,opts:own,pick:own[0]||null})}
  const sc=i=>SK.reduce((t,k,j)=>t+i.st[j]*(wt[k]||.2),0),A=[0,1,2,3,4].map(s=>I.filter(i=>i.slot===s+3&&i.c===cn).sort((x,y)=>sc(y)+near(y)-sc(x)-near(x)));
  const spirit=i=>{const br=exo(b)?.br?.[b.q]||[],n=new Set(i.plugs.map(p=>hash.p[p]));return br.filter(x=>n.has(low(x))).length},xs=A.flat().filter(i=>i.x&&exoOf(i)?.n===b.xa).sort((x,y)=>spirit(y)-spirit(x)||sc(y)+near(y)-sc(x)-near(x)),x=b.xa?xs[0]:null;
  const nS=b.set?+b.sc:0,nT=b.set2?2:0,per=A.map((l,s)=>x&&x.slot===s+3?[x]:[...new Set([l.find(i=>!i.x&&setOf(i)===b.set&&b.set),l.find(i=>!i.x&&setOf(i)===b.set2&&b.set2),l.find(i=>!i.x)].filter(Boolean)),...(l.some(i=>!i.x)?[]:[null])]);
  let best=null;(function go(s,l){if(s===5){const c=n=>n?l.filter(i=>i&&!i.x&&setOf(i)===n).length:0,v=Math.min(c(b.set),nS)*1e5+Math.min(c(b.set2),nT)*9e4+l.reduce((t,i)=>t+(i?sc(i)+near(i):0),0);if(!best||v>best.v)best={v,l};return}per[s].forEach(i=>go(s+1,[...l,i]))})(0,[]);
  A.forEach((l,s)=>R.push({s:s+3,opts:l,pick:best.l[s]}));
  R.forEach(r=>{if(E.pick[r.s]!==undefined){r.pick=r.opts.find(i=>i.id===E.pick[r.s])||null;r.by=1}});
  // only one exotic gun and one exotic armour piece can be worn, so swap out one that would be left on
  const wear=r=>r.pick||on(r.s);for(const g of[R.slice(0,3),R.slice(3)]){const ch=g.filter(r=>r.pick?.x);if(ch.length!==1)continue;g.filter(r=>!r.pick&&!r.by&&on(r.s)?.x).forEach(r=>{const l=I.filter(i=>i.slot===r.s&&!i.x&&!i.post&&(r.s<3||i.c===cn)).sort((p,q)=>roll(q)+near(q)*20-roll(p)-near(p)*20);if(l[0]){r.pick=l[0];r.opts=[...r.opts,...l.slice(0,20)];r.swap=1}})}
  const miss=[];b.w.forEach((h,s)=>{const w=WH[h];if(w&&!R[s].opts.some(i=>gun(i)===w||gun(i)&&low(strip(gun(i).n))===low(strip(w.n))))miss.push(w.n)});if(b.xa&&!x)miss.push(b.xa);
  const have=n=>R.slice(3).filter(r=>{const i=wear(r);return i&&!i.x&&setOf(i)===n}).length;if(nS&&have(b.set)<nS)miss.push(`${nS-have(b.set)} more of ${b.set}`);if(nT&&have(b.set2)<nT)miss.push(`${nT-have(b.set2)} more of ${b.set2}`);
  const two=[R.slice(0,3),R.slice(3)].map((g,k)=>g.filter(r=>wear(r)?.x).length>1?`Two exotic ${k?'armour pieces':'guns'} can’t be worn together. Change one of them.`:'').filter(Boolean);
  return{R,miss,two,on,chars:mineC,roll:i=>gun(i)?rollOf(gun(i),i,b.q):{names:[]}}}
 const place=i=>i.loc===E.char?i.eq?'already on':'on this character':i.post?'in the Postmaster':i.loc==='vault'?'in the vault':`on your ${CLS[E.inv.chars.find(c=>c.id===i.loc)?.c]||'other character'}`;
 const over=h=>{const o=document.querySelector('#over'),f=document.activeElement?.id;o.hidden=false;o.innerHTML=`<div role="dialog" aria-modal="true" aria-label="Equip a build" class="eq">${h}</div>`;(f&&document.getElementById(f)||o.querySelector('button,select'))?.focus({preventScroll:true})};
 const showing=()=>!!document.querySelector('#over:not([hidden]) .eq');
 function draw(){if(!E)return;const b=E.b,ti=`<h3>Equip ${esc(b.n||`${b.e} ${b.c}`)}</h3>`,x='<button data-pc="shut">Close</button>',j=st.job;
  if(E.sent&&j){const pr=j.problems?.length?`<p><b>Not done:</b></p><ul>${j.problems.map(p=>`<li>${esc(p)}</li>`).join('')}</ul>`:'';
   if(j.phase==='working')return over(ti+`<p role="status"><b>${esc(j.text)}…</b></p><p class="help">You can close this window. It carries on.</p><div class="acts">${x}<button data-pc="stop">Stop</button></div>`);
   if(j.phase==='waiting')return over(ti+`<p role="status"><b>Your gear is on your character, but you’re in an activity.</b></p><p>Bungie only lets apps equip gear in orbit, in a social space or while you’re offline. The app tries again every 30 seconds and finishes by itself when you get there. You can also equip the pieces in game now.</p>${pr}<div class="acts">${x}<button data-pc="stop">Stop trying</button></div>`);
   return over(ti+(j.failed?`<p class="pcerr" role="alert">${esc(j.failed)}</p>`:`<p class="pcok" role="status">${j.problems?.length?'Mostly done.':'Done.'} ${j.done.moved} moved, ${j.done.equipped} equipped, ${j.done.set} ability, perk and mod changes.</p>`)+pr+`<div class="acts">${x}<button data-pc="again">Check it again</button></div>`)}
  if(E.err)return over(ti+`<p class="pcerr" role="alert">${esc(E.err)}</p><div class="acts">${st.signedIn?'<button class="go" data-pc="again">Try again</button>':'<button class="go" data-pc="go">Go to sign in</button>'}${x}</div>`);
  if(!E.inv)return over(ti+`<p role="status"><b>Finding your gear…</b></p><div class="acts">${x}</div>`);
  const p=plan();if(!p)return over(ti+`<p>This build is for a ${esc(b.c)}, and there isn’t one on this account.</p><div class="acts">${x}</div>`);E.plan=p;
  const lab=(r,i)=>`${nameOf(i)}${r.s<3&&p.roll(i).names.length?`: ${p.roll(i).names.join(' + ')}`:r.s>2?` (${setOf(i)&&!nameOf(i).includes(setOf(i))?setOf(i)+', ':''}${SK.map((k,n)=>[i.st[n],STAT[k]]).sort((a,c)=>c[0]-a[0]).slice(0,2).map(z=>`${z[1]} ${z[0]}`).join(', ')})`:''}, ${place(i)}`;
  const row=r=>{const now=p.on(r.s),i=r.pick,l=r.opts.slice(0,30);if(i&&!l.includes(i))l.unshift(i);const pc=i&&(r.s<3?wpic(WH[hash.w[i.h]],'m'):apic(hash.a[i.h],'m'));
   return`<div class="eqr"><b>${r.s<3?WS[r.s]:SLOT[r.s-3]}</b>${pc||'<span></span>'}<span><select id="eq-${r.s}" data-eq="${r.s}" aria-label="${r.s<3?WS[r.s]:SLOT[r.s-3]}">${opt([['','Keep '+(now?nameOf(now):'what’s on')],...l.map(i=>[i.id,lab(r,i)])],i?.id||'')}</select>${r.swap?'<span class="help">Only one exotic can be worn, so the one you have on comes off.</span>':r.want&&!r.opts.length?`<span class="help">You don’t have ${esc(r.want)}.</span>`:''}</span></div>`};
  over(ti+(p.chars.length>1?`<label for="eq-char">Character<select id="eq-char" data-eq="char">${opt(p.chars.map((c,i)=>[c.id,`${CLS[c.c]}, power ${c.light}${i?'':', played last'}`]),E.char)}</select></label>`:'')+
   `<p>These go on your ${esc(b.c)}. Anything in the vault or on another character is brought over.</p>${p.R.map(row).join('')}
   <label class="got"><input type="checkbox" data-eqo="sub"${E.opt.sub?' checked':''}><span>Set the ${esc(b.e)} subclass, abilities, aspects and fragments</span></label>
   <label class="got"><input type="checkbox" data-eqo="mods"${E.opt.mods?' checked':''}><span>Set the build’s armour mods. Tuning isn’t changed.</span></label>
   ${p.miss.length?`<p><b>You don’t have:</b> ${p.miss.map(esc).join(', ')}.</p>`:''}${p.two.map(t=>`<p class="pcerr">${esc(t)}</p>`).join('')}
   <div class="acts"><button class="go" data-pc="wear"${p.two.length?' disabled':''}>Equip on my ${esc(b.c)}</button>${x}</div>`)}
 async function openE(k,v){E={b:k==='s'?clone(items[v]):k==='p'?fromPreset(D.presets[+v]):clone(S.b),pick:{},opt:{sub:true,mods:true}};const m=E;
  if(st.job&&st.job.phase!=='done'){m.sent=1;m.b.n=st.job.name;return draw()}
  if(!st.signedIn){m.err='Sign in with Bungie first, so the app can find your gear.';return draw()}
  draw();hash=hash||await(await fetch('hashes.json')).json();maps();const s=await H.inventory();if(E!==m)return;const{inventory,error,...rest}=s;st=rest;if(error)m.err=error;else m.inv=inventory;if(showing())draw()}
 async function wear(){const b=E.b,p=E.plan,perks={};p.R.slice(0,3).forEach(r=>{if(r.pick)perks[r.pick.id]=p.roll(r.pick).names.map(low)});E.sent=1;
  const{gear,error,...rest}=await H.equip({name:b.n||`${b.e} ${b.c}`,char:E.char,items:p.R.filter(r=>r.pick).map(r=>r.pick.id),perks,sub:E.opt.sub?{e:b.e==='Prismatic'?'prism':b.e.toLowerCase(),super:b.super,class:b.cls,melee:b.melee,grenade:b.gren,aspect:b.asp.filter(Boolean),fragment:b.frag.filter(Boolean)}:null,
   mods:E.opt.mods?SLOT.map((_,i)=>[b.arm[i]?.m?STAT[b.arm[i].m]+' Mod':'',...(b.mods?.[i]||[])].filter(Boolean)):null});st=rest;if(error){E.sent=0;E.err=error}draw()}

 // ---- live updates: say what dropped, and whether to keep it
 let known=null,fresh=[];
 function drops(g,r){const ids=new Set(g.items.map(i=>i.id));if(known&&known.n===g.name)r.g.forEach(([id,str])=>{if(known.ids.has(id))return;const[h,c,f]=str.split('~'),w=WH[h],j=judge(h,{c:c.split('/').map(x=>x?x.split('.').map(Number):[]),f});fresh.unshift({h,n:w.n,t:j?`${word(j.s)}, best for ${PS[j.q]}`:w.x?'Exotic':'No verdict',k:tcols(w).map(i=>j?.sel[i]).filter(x=>x!=null).map(x=>P(x).n).join(' + ')})});fresh.length=Math.min(fresh.length,20);known={n:g.name,ids}}
 const strip2=()=>{let u=document.querySelector('#drop');const f=fresh.find(x=>!x.hid);if(!f){u?.remove();return}const more=fresh.filter(x=>!x.hid).length-1;if(!u){u=document.createElement('div');u.id='drop';u.setAttribute('role','status');document.querySelector('header').after(u)}
  u.innerHTML=`<span><b>New: ${esc(f.n)}</b>${f.k?` with ${esc(f.k)}`:''}. ${esc(f.t)}.${more>0?` And ${more} more.`:''}</span><button data-act="open" data-h="${f.h}">Open</button><button data-pc="hush">Dismiss</button>`};
 const newL=()=>fresh.length?`<div class="pan"><h3>New since you opened the app</h3><ul class="dr">${fresh.map(f=>`<li><button class="txt" data-act="open" data-h="${f.h}">${esc(f.n)}</button> ${f.k?esc(f.k)+'. ':''}<b>${esc(f.t)}</b></li>`).join('')}</ul></div>`:'';
 // wait for the library to load before touching it
 const up=new Promise(r=>{const t=setInterval(()=>{try{if(ready){clearInterval(t);r()}}catch{}},50)});
 H.onChange(set);
 up.then(async()=>{st=await H.status();if(!seen()&&!who()&&!location.hash.slice(1))location.hash='signin';if(cur()==='signin')redraw();head();if(st.signedIn)set(await H.sync())});
 return{page,panel,eq}})();
