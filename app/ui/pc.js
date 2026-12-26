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
 let was3='',down=0;addEventListener('pointerdown',()=>down=Date.now(),true);['pointerup','pointercancel'].forEach(n=>addEventListener(n,()=>setTimeout(()=>down=0),true));
 const up1=async()=>{while(down&&Date.now()-down<3000)await new Promise(r=>setTimeout(r,30))};
 async function set(s){if(!s)return;const{gear:g,error,quiet,ended,tick,inventory,chars:chars1,started,...rest}=s;st=rest;if(error)err=error;else if(g||st.busy||st.waiting)err='';let ch=true;
  if(g){await up;try{ch=await take(g,quiet)}catch(e){if(!quiet)err='Your gear arrived but couldn’t be read. Try updating again.'}}
  if(ended){msg='';err='Your Bungie sign-in ran out, so live updates have stopped. Sign in again to carry on.';toast('Bungie sign-in ran out. Sign in again for live updates')}
  if(inventory){INV=inventory}else if(!st.signedIn)INV=null;
  if(E?.sent&&showing())draw();jobs();if(!INV&&document.querySelector('#over:not([hidden]) .box'))does.shut();
  if(cur()==='characters'&&ready&&(chars1||!tick||inventory)){const now=JSON.stringify([INV,st.signedIn,err]);if(now!==was3&&!(quiet&&document.querySelector('#main select:open'))){was3=now;await up1();const y=scrollY;redraw();scrollTo(0,y)}return head()}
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
  <aside><h3>What signing in does</h3><ul><li>You sign in on Bungie’s own website, with Steam, PlayStation, Xbox or whichever account you play on. This app never sees your password.</li><li>It reads your vault, characters and gear. It only moves, equips or changes anything when you choose it, on a build or on the Characters screen, and it can’t dismantle or delete anything.</li><li>Your gear list stays on this PC.</li><li>While the app is open, it checks for new drops every minute. Bungie’s permission lasts about an hour, then you sign in again to carry on.</li></ul><p class="help">Version ${esc(st.version)}. New versions arrive by themselves.</p></aside></div>`;head()}
 const panel=n=>newL()+`<div class="pan"><h3>${n?'Update from Bungie':'Bring in your guns and armour'}</h3>${note()}${st.ready?acts()+last():'<div class="acts"><button class="go" data-pc="go">Set up Bungie sign-in</button></div>'}</div>`;

 const does={async in(){err='';msg='';await set(await H.signIn())},async sync(){err='';msg='';await set(await H.sync())},async out(){msg='';await set(await H.signOut());redraw()},
  skip(){store.set('pc-seen',true);location.hash='weapons'},seegear(){S.gv='own';location.hash='gear'},go(){document.querySelector('#over').hidden=true;location.hash='signin'},edit(){edit=true;page()},restart(){H.restart()},equip(b){openE(b.dataset.k,b.dataset.v)},wear,shut(){document.querySelector('#over').hidden=true;jobs()},again(){const o=E;E={b:o.b,pick:{},opt:o.opt};const m=E;draw();H.inventory().then(async s=>{hash=hash||await(await fetch('hashes.json')).json();maps();const{inventory,error,...rest}=s;st=rest;if(error)m.err=error;else m.inv=inventory;if(E===m&&showing())draw()})},async stop(b){await set({...await H.stopEquip(+b.dataset.v),tick:true})},hidejob(b){hidJobs.add(+b.dataset.v);jobs()},char(b){store.set('pc-char',b.dataset.v);chars()},reload(){err=was3='';chars()},item(b){itemBox(b.dataset.v)},art(b){artBox(b.dataset.v)},wearart(b){const a=INV?.arts.find(a=>a.id===b.dataset.v);does.shut();if(a)doJob({name:hash.art[a.h][0],char:a.loc,art:{id:a.id,h:a.h}})},
  tolo(){if(cur()==='characters')return document.querySelector('#ingame')?.scrollIntoView();wantLo=1;location.hash='characters'},losave(b){const had=items['ig-'+b.dataset.v.replace('.','-')];loSave(b.dataset.v.split('.'));reflow();toast(had?'Your copy is up to date':'Copied to your builds')},loall(){const u=unsaved();u.forEach(loSave);reflow();toast(`${u.length} loadouts copied to your builds`)},slot(b){slotBox(b.dataset.v)},
  puton(b){const i=INV?.items.find(i=>i.id===b.dataset.v);does.shut();if(i)doJob({name:nameOf(i),char:b.dataset.to,items:[i.id]})},send(b){const i=INV?.items.find(i=>i.id===b.dataset.v);does.shut();if(i)doJob({name:nameOf(i),moves:[{id:i.id,to:b.dataset.to}]})},
  sub(b){if(b.getAttribute('aria-pressed')!=='true')doJob({name:`${EN[b.dataset.v]} subclass`,char:me().id,sub:{e:b.dataset.v}})},hush(){fresh.forEach(f=>f.hid=1);strip2()}};
 document.addEventListener('click',e=>{const b=e.target.closest('[data-pc]');if(b)does[b.dataset.pc]?.(b)});
 document.addEventListener('change',e=>{const d=e.target.dataset;if(d.eqo)E.opt[d.eqo]=e.target.checked;else if(d.sub){const c=me(),on=INV.subs.find(s=>s.loc===c.id&&s.eq),[k,n]=d.sub.split('.'),now=subNow(on),v=e.target.value;if(!v)return;const l=[...(Array.isArray(now[k])?now[k]:[])];l[+n]=v;doJob({name:v,char:c.id,sub:{e:hash.sub[on.h][1],[k]:Array.isArray(now[k])?l.filter(Boolean):v}})}else if(d.eq==='char'){E.char=e.target.value;E.pick={};draw()}else if(d.eq){E.pick[d.eq]=e.target.value;draw()}});
 document.addEventListener('input',e=>{if(e.target.id==='spq'){SP.t=e.target.value;document.querySelector('#spl').innerHTML=slotRows()}});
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
  const near=i=>(b.ids?.includes(i.id)?1e3:0)+(i.loc===E.char?.3+(i.eq?.2:0):0),gun=i=>WH[hash.w[i.h]],roll=i=>{const w=gun(i);return w?rollOf(w,i,b.q).s:0};
  for(let s=0;s<3;s++){const w=WH[b.w[s]],nm=w&&low(strip(w.n)),own=w?I.filter(i=>{const g=gun(i);return i.slot===s&&(g===w||g&&low(strip(g.n))===nm)}).sort((x,y)=>roll(y)+near(y)-roll(x)-near(x)):I.filter(i=>i.slot===s&&b.ids?.includes(i.id));
   R.push({s,want:w?.n,opts:own,pick:own[0]||null})}
  const sc=i=>SK.reduce((t,k,j)=>t+i.st[j]*(wt[k]||.2),0),A=[0,1,2,3,4].map(s=>I.filter(i=>i.slot===s+3&&i.c===cn).sort((x,y)=>sc(y)+near(y)-sc(x)-near(x)));
  const spirit=i=>{const br=exo(b)?.br?.[b.q]||[],n=new Set(i.plugs.map(p=>hash.p[p]));return br.filter(x=>n.has(low(x))).length},xs=A.flat().filter(i=>i.x&&exoOf(i)?.n===b.xa).sort((x,y)=>(near(y)>=1e3)-(near(x)>=1e3)||spirit(y)-spirit(x)||sc(y)+near(y)-sc(x)-near(x)),x=b.xa?xs[0]:null;
  const nS=b.set?+b.sc:0,nT=b.set2?2:0,per=A.map((l,s)=>x&&x.slot===s+3?[x]:[...new Set([l.find(i=>!i.x&&setOf(i)===b.set&&b.set),l.find(i=>!i.x&&setOf(i)===b.set2&&b.set2),l.find(i=>!i.x)].filter(Boolean)),...(l.some(i=>!i.x)?[]:[null])]);
  let best=null;(function go(s,l){if(s===5){const c=n=>n?l.filter(i=>i&&!i.x&&setOf(i)===n).length:0,v=Math.min(c(b.set),nS)*1e5+Math.min(c(b.set2),nT)*9e4+l.reduce((t,i)=>t+(i?sc(i)+near(i):0),0);if(!best||v>best.v)best={v,l};return}per[s].forEach(i=>go(s+1,[...l,i]))})(0,[]);
  A.forEach((l,s)=>R.push({s:s+3,opts:l,pick:best.l[s]}));
  R.forEach(r=>{if(E.pick[r.s]!==undefined){r.pick=r.opts.find(i=>i.id===E.pick[r.s])||null;r.by=1}});
  // only one exotic gun and one exotic armour piece can be worn, so swap out one that would be left on
  const wear=r=>r.pick||on(r.s);for(const g of[R.slice(0,3),R.slice(3)]){const ch=g.filter(r=>r.pick?.x);if(ch.length!==1)continue;g.filter(r=>!r.pick&&!r.by&&on(r.s)?.x).forEach(r=>{const l=I.filter(i=>i.slot===r.s&&!i.x&&!i.post&&(r.s<3||i.c===cn)).sort((p,q)=>roll(q)+near(q)*20-roll(p)-near(p)*20);if(l[0]){r.pick=l[0];r.opts=[...r.opts,...l.slice(0,20)];r.swap=1}})}
  const miss=[];b.w.forEach((h,s)=>{const w=WH[h];if(w&&!R[s].opts.some(i=>gun(i)===w||gun(i)&&low(strip(gun(i).n))===low(strip(w.n))))miss.push(w.n)});if(b.xa&&!x)miss.push(b.xa);
  const have=n=>R.slice(3).filter(r=>{const i=wear(r);return i&&!i.x&&setOf(i)===n}).length;if(nS&&have(b.set)<nS)miss.push(`${nS-have(b.set)} more of ${b.set}`);if(nT&&have(b.set2)<nT)miss.push(`${nT-have(b.set2)} more of ${b.set2}`);
  const two=[R.slice(0,3),R.slice(3)].map((g,k)=>g.filter(r=>wear(r)?.x).length>1?`Two exotic ${k?'armour pieces':'guns'} can’t be worn together. Change one of them.`:'').filter(Boolean);
  return{R,miss,two,on,chars:mineC,roll:i=>b.pk?.[i.id]?{names:b.pk[i.id]}:gun(i)?rollOf(gun(i),i,b.q):{names:[]}}}
 const place=i=>i.loc===E.char?i.eq?'already on':'on this character':i.post?'in the Postmaster':i.loc==='vault'?'in the vault':`on your ${CLS[E.inv.chars.find(c=>c.id===i.loc)?.c]||'other character'}`;
 const over=(h,k)=>{const o=document.querySelector('#over'),f=document.activeElement?.id;o.hidden=false;o.innerHTML=`<div role="dialog" aria-modal="true" aria-label="${k||'Equip a build'}" class="eq${k?' box':''}">${h}</div>`;(f&&document.getElementById(f)||o.querySelector('button,select'))?.focus({preventScroll:true})};
 const showing=()=>!!document.querySelector('#over:not([hidden]) .eq:not(.box)');
 function draw(){if(!E)return;const b=E.b,ti=`<h3>Equip ${esc(b.n||`${b.e} ${b.c}`)}</h3>`,x='<button data-pc="shut">Close</button>',j=(st.jobs||[]).find(j=>j.id===E.sent);
  if(E.sent&&j){const pr=j.problems?.length?`<p><b>Not done:</b></p><ul>${j.problems.map(p=>`<li>${esc(p)}</li>`).join('')}</ul>`:'';
   if(j.phase==='working'||j.phase==='queued')return over(ti+`<p role="status"><b>${esc(j.text)}…</b></p><p class="help">You can close this window. It carries on.</p><div class="acts">${x}<button data-pc="stop" data-v="${j.id}">Stop</button></div>`);
   if(j.phase==='waiting')return over(ti+`<p role="status"><b>Your gear is on your character, but you’re in an activity.</b></p><p>Bungie only lets apps equip gear in orbit, in a social space or while you’re offline. The app tries again every 30 seconds and finishes by itself when you get there. You can also equip the pieces in game now.</p>${pr}<div class="acts">${x}<button data-pc="stop" data-v="${j.id}">Stop trying</button></div>`);
   return over(ti+(j.failed?`<p class="pcerr" role="alert">${esc(j.failed)}</p>`:`<p class="pcok" role="status">${j.problems?.length?'Mostly done.':'Done.'} ${j.done.moved} moved, ${j.done.equipped} equipped, ${j.done.set} ability, perk and mod changes.</p>`)+pr+(j.notes||[]).map(n=>`<p>${esc(n)}</p>`).join('')+`<div class="acts">${x}<button data-pc="again">Check it again</button></div>`)}
  if(E.err)return over(ti+`<p class="pcerr" role="alert">${esc(E.err)}</p><div class="acts">${st.signedIn?'<button class="go" data-pc="again">Try again</button>':'<button class="go" data-pc="go">Go to sign in</button>'}${x}</div>`);
  if(!E.inv)return over(ti+`<p role="status"><b>Finding your gear…</b></p><div class="acts">${x}</div>`);
  const p=plan();if(!p)return over(ti+`<p>This build is for a ${esc(b.c)}, and there isn’t one on this account.</p><div class="acts">${x}</div>`);E.plan=p;
  const lab=(r,i)=>`${nameOf(i)}${r.s<3&&p.roll(i).names.length?`: ${p.roll(i).names.join(' + ')}`:r.s>2?` (${setOf(i)&&!nameOf(i).includes(setOf(i))?setOf(i)+', ':''}${SK.map((k,n)=>[i.st[n],STAT[k]]).sort((a,c)=>c[0]-a[0]).slice(0,2).map(z=>`${z[1]} ${z[0]}`).join(', ')})`:''}, ${place(i)}`;
  const row=r=>{const now=p.on(r.s),i=r.pick,l=r.opts.slice(0,30);if(i&&!l.includes(i))l.unshift(i);const pc=i&&(r.s<3?wpic(WH[hash.w[i.h]],'m'):apic(hash.a[i.h],'m'));
   return`<div class="eqr"><b>${r.s<3?WS[r.s]:SLOT[r.s-3]}</b>${pc||'<span></span>'}<span><select id="eq-${r.s}" data-eq="${r.s}" aria-label="${r.s<3?WS[r.s]:SLOT[r.s-3]}">${opt([['','Keep '+(now?nameOf(now):'what’s on')],...l.map(i=>[i.id,lab(r,i)])],i?.id||'')}</select>${r.swap?'<span class="help">Only one exotic can be worn, so the one you have on comes off.</span>':r.want&&!r.opts.length?`<span class="help">You don’t have ${esc(r.want)}.</span>`:''}</span></div>`};
  over(ti+(p.chars.length>1?`<label for="eq-char">Character<select id="eq-char" data-eq="char">${opt(p.chars.map((c,i)=>[c.id,`${CLS[c.c]}, power ${c.light}${i?'':', played last'}`]),E.char)}</select></label>`:'')+
   `<p>These go on your ${esc(b.c)}. Anything in the vault or on another character is brought over.</p>${p.R.map(row).join('')}
   <label class="got"><input type="checkbox" data-eqo="sub"${E.opt.sub?' checked':''}><span>Set the ${esc(b.e)} subclass, abilities, aspects and fragments</span></label>
   <label class="got"><input type="checkbox" data-eqo="mods"${E.opt.mods?' checked':''}><span>Set the build’s armour mods. Tuning isn’t changed.</span></label>${b.art?`
   <label class="got"><input type="checkbox" data-eqo="art"${E.opt.art?' checked':''}><span>Put on ${esc(hash.art[b.art.h][0])} with this build’s artifact perks</span></label>`:''}
   ${p.miss.length?`<p><b>You don’t have:</b> ${p.miss.map(esc).join(', ')}.</p>`:''}${p.two.map(t=>`<p class="pcerr">${esc(t)}</p>`).join('')}
   <div class="acts"><button class="go" data-pc="wear"${p.two.length?' disabled':''}>Equip on my ${esc(b.c)}</button>${x}</div>`)}
 async function openE(k,v){E={b:k==='s'?clone(items[v]):k==='p'?fromPreset(D.presets[+v]):k==='l'?fromLoad(...v.split('.')):clone(S.b),pick:{},opt:{sub:true,mods:true,art:true}};const m=E;
  if(!st.signedIn){m.err='Sign in with Bungie first, so the app can find your gear.';return draw()}
  draw();hash=hash||await(await fetch('hashes.json')).json();maps();const s=await H.inventory();if(E!==m)return;const{inventory,error,...rest}=s;st=rest;if(error)m.err=error;else m.inv=inventory;if(showing())draw()}
 async function wear(){const b=E.b,p=E.plan,perks={};p.R.slice(0,3).forEach(r=>{if(r.pick)perks[r.pick.id]=p.roll(r.pick).names.map(low)});
  const{started,error,...rest}=await H.equip({name:b.n||`${b.e} ${b.c}`,char:E.char,items:p.R.filter(r=>r.pick).map(r=>r.pick.id),perks,sub:E.opt.sub?{e:b.e==='Prismatic'?'prism':b.e.toLowerCase(),super:b.super,class:b.cls,melee:b.melee,grenade:b.gren,aspect:b.asp.filter(Boolean),fragment:b.frag.filter(Boolean)}:null,
   art:E.opt.art&&b.art||null,mods:!E.opt.mods?null:b.ex?.k===exKey(b)?b.ex.m:SLOT.map((_,i)=>[b.arm[i]?.m?STAT[b.arm[i].m]+' Mod':'',...(b.mods?.[i]||[])].filter(Boolean))});st=rest;if(error)E.err=error;else E.sent=started;draw();jobs()}

 // ---- Characters: what each one has on and is carrying, and changing it
 let INV=null,asked=false,seenJobs=new Set(),hidJobs=new Set();
 const EN={arc:'Arc',solar:'Solar',void:'Void',stasis:'Stasis',strand:'Strand',prism:'Prismatic'},SL=s=>[...WS,...SLOT][s];
 const chOf=id=>INV.chars.find(c=>c.id===id),chName=c=>CLS[c.c]+(INV.chars.filter(o=>o.c===c.c).length>1?` (${c.light})`:''),whereIs=i=>i.loc==='vault'?'the vault':`your ${chName(chOf(i.loc))}`;
 const me=()=>chOf(store.get('pc-char',''))||INV.chars[0],libOf=i=>WH[hash.w[i.h]];
 function judged(i){const w=libOf(i);if(!w||w.x)return null;const n=new Set(i.plugs.map(p=>hash.p[p]).filter(Boolean));return judge(w.h,{c:w.p.map(c=>c.filter(k=>n.has(low(P(k).n))))})}
 const icon=(i,c)=>(i.slot<3?wpic(libOf(i),c):apic(hash.a[i.h],c))||`<i class="ic w ${c||''} noic" aria-hidden="true">${esc(nameOf(i)[0])}</i>`;
 const perksOf=i=>{const w=libOf(i),j=judged(i);return w&&!w.x&&j?tcols(w).map(k=>j.sel[k]).filter(x=>x!=null).map(x=>P(x).n).join(' + '):''};
 const statsOf=i=>SK.map((k,n)=>[i.st[n],STAT[k]]).filter(x=>x[0]>0).sort((a,b)=>b[0]-a[0]).slice(0,3).map(x=>`${x[1]} ${x[0]}`).join(', ');
 const about1=i=>i.slot<3?[libOf(i)?.t,perksOf(i)].filter(Boolean).join(', '):[i.x?'Exotic':setOf(i),statsOf(i)].filter(Boolean).join(', ');
 const verd=i=>{const j=judged(i);return j?word(j.s):''};
 const reflow=()=>{const y=scrollY;chars();scrollTo(0,y)};
 const doJob=async j=>{const{started,error,...rest}=await H.equip(j);st=rest;if(error)toast(error);jobs()};
 async function loadChars(){if(asked)return;asked=true;hash=hash||await(await fetch('hashes.json')).json();await set({...await H.inventory(),chars:1});asked=false}
 function chars(){const M=document.querySelector('#main');if(!st.signedIn){M.innerHTML=`<h2>Characters</h2><p>Sign in with Bungie to see what each character has on and is carrying, and to change it from here.</p>${note()}<div class="acts"><button class="go" data-pc="${st.ready?'in':'go'}">Sign in with Bungie</button></div>`;return}
  if(!INV||!hash){M.innerHTML=`<h2>Characters</h2><p role="status">${err?esc(err):'Finding your characters…'}</p>${err?'<div class="acts"><button data-pc="reload">Try again</button></div>':''}`;if(!err)loadChars();return}
  maps();if(!INV.chars.length){M.innerHTML='<h2>Characters</h2><p>This account has no Destiny 2 characters.</p>';return}
  const c=me(),I=INV.items,mine=I.filter(i=>i.loc===c.id),post=mine.filter(i=>i.post),subs=INV.subs.filter(s=>s.loc===c.id),on=subs.find(s=>s.eq);
  const slot=s=>{const l=mine.filter(i=>i.slot===s&&!i.post),e=l.find(i=>i.eq),r=l.filter(i=>!i.eq).sort((a,b)=>b.x-a.x||nameOf(a).localeCompare(nameOf(b))),o=I.filter(i=>i.slot===s&&i.loc!==c.id&&(s<3||i.c===c.c)).length;
   return`<section class="cs"><h4>${SL(s)}</h4>${e?`<button class="con" data-pc="item" data-v="${e.id}">${icon(e)}<span><b class="n">${esc(nameOf(e))}</b><span class="meta">${esc(about1(e))}</span>${verd(e)?`<span class="meta">${verd(e)}</span>`:''}</span></button>`:'<p class="help">Nothing on</p>'}${e?chips(e):''}<div class="bag" aria-label="Also carrying">${r.map(i=>`<button data-pc="item" data-v="${i.id}" title="${esc(nameOf(i))}" aria-label="${esc(nameOf(i))}">${icon(i,'m')}</button>`).join('')}${o?`<button class="txt" id="get-${s}" data-pc="slot" data-v="${s}">Bring one over (${o})</button>`:''}</div></section>`};
  M.innerHTML=`<h2>Characters</h2><div class="seg">${INV.chars.map(x=>`<button data-pc="char" data-v="${x.id}" aria-pressed="${x===c}">${esc(chName(x))}</button>`).join('')}${c.lo.length?`<button class="txt" data-pc="tolo">In-game loadouts (${c.lo.length})</button>`:''}</div>
   <p class="cst"><b>Power ${c.light}</b>${SK.map((k,n)=>`<span>${xp('stat',k,'s')}${STAT[k]} ${c.st[n]}</span>`).join('')}</p>
   <div class="cg"><div>${subHtml(c,subs,on)}${artHtml(c)}</div><div><h3>Weapons</h3>${[0,1,2].map(slot).join('')}</div><div><h3>Armour</h3>${[3,4,5,6,7].map(slot).join('')}</div></div>
   ${loads(c)}
   ${post.length?`<section class="b"><h3>Postmaster</h3><div class="bag">${post.map(i=>`<button data-pc="item" data-v="${i.id}" title="${esc(nameOf(i))}" aria-label="${esc(nameOf(i))}">${icon(i,'m')}</button>`).join('')}</div></section>`:''}
   <p class="help">Pick any piece to equip or move it. You can move gear at any time. Bungie only lets apps equip gear or change abilities in orbit, in a social space or while you’re offline, so anything you pick during an activity is put on when you leave it.</p>`;if(wantLo){wantLo=0;setTimeout(()=>document.querySelector('#ingame')?.scrollIntoView(),80)}}
 const plugN=p=>hash.plug[p]?.[0]||'';
 function subNow(on){const[,,k]=hash.sub[on.h],a=x=>k.map((z,i)=>i).filter(i=>k[i]===x&&on.sockets[i]?.on).map(i=>plugN(on.sockets[i].p)).map(n=>/^Empty/.test(n)?'':n);return{super:a('super')[0],class:a('class')[0],melee:a('melee')[0],grenade:a('grenade')[0],aspect:a('aspect'),fragment:a('fragment')}}
 function subHtml(c,subs,on){if(!on)return'<h3>Subclass</h3><p class="help">Bungie didn’t say which subclass is on.</p>';const e=EN[hash.sub[on.h][1]],b={c:CLS[c.c],e},now=subNow(on),shut=new Set(c.shut);
  const pick=(lab,k,n,v,used=[])=>{const l=ab(b.c,e,k).map(a=>a.n).filter(x=>x===v||!used.includes(x)&&!shut.has(x));if(v&&!l.includes(v))l.unshift(v);const id=`sb-${k}-${n}`;return`<label for="${id}">${lab}<span class="sel">${v?apk(b,v,k,'m'):''}<select id="${id}" data-sub="${k}.${n}">${opt([...(v?[]:[['','Empty']]),...l.sort((x,y)=>x.localeCompare(y))],v||'')}</select></span></label>`};
  return`<h3>Subclass</h3><div class="seg">${subs.sort((x,y)=>hash.sub[x.h][1].localeCompare(hash.sub[y.h][1])).map(s=>{const n=EN[hash.sub[s.h][1]];return`<button data-pc="sub" data-v="${hash.sub[s.h][1]}" aria-pressed="${s.eq}">${el(n)}${n}</button>`}).join('')}</div>
   <div class="form subf">${pick('Super','super',0,now.super)}${pick('Class ability','class',0,now.class)}${pick('Melee','melee',0,now.melee)}${pick('Grenade','grenade',0,now.grenade)}${now.aspect.map((v,i)=>pick(`Aspect ${i+1}`,'aspect',i,v,now.aspect)).join('')}${now.fragment.map((v,i)=>pick(`Fragment ${i+1}`,'fragment',i,v,now.fragment)).join('')}</div>`}
 function itemBox(id){const i=INV.items.find(i=>i.id===id);if(!i)return;const c=me(),w=libOf(i),A=(t,p,to,go)=>`<button${go?' class="go"':''} data-pc="${p}" data-v="${i.id}" data-to="${to}">${t}</button>`,can=INV.chars.filter(x=>i.slot<3||x.c===i.c),j=judged(i);
  const a=[];if(!(i.eq&&i.loc===c.id)&&can.includes(c))a.push(A(`Equip on my ${esc(chName(c))}`,'puton',c.id,1));if(i.post)a.push(A('Collect it','send',i.loc));
  if(!i.eq){can.filter(x=>i.post||x.id!==i.loc).filter(x=>!(i.post&&x.id===i.loc)).forEach(x=>a.push(A(`Move to my ${esc(chName(x))}`,'send',x.id)));if(i.loc!=='vault')a.push(A('Move to the vault','send','vault'))}
  over(`<div class="wp">${icon(i)}<div><h3 style="margin:0">${esc(nameOf(i))}</h3><span class="meta">${SL(i.slot)}, ${i.post?'in the Postmaster on ':i.eq?'worn by ':i.loc==='vault'?'in ':'on '}${esc(whereIs(i))}${i.locked?', locked':''}${i.crafted?', crafted':''}</span></div></div>
   ${about1(i)?`<p style="margin-top:12px">${esc(about1(i))}</p>`:''}${chips(i,1)?`<h4 style="margin:12px 0 0">On it now</h4>${chips(i,1)}`:''}${j?`<p><b>${word(j.s)}</b>, best for ${PS[j.q]} (${j.s})</p>`:''}<div class="acts">${a.join('')}${w?`<button data-act="open" data-h="${w.h}">See every roll</button>`:''}<button data-pc="shut">Close</button></div>`,'Your gear')}
 // what's in each socket: the main perks on a card, everything in the piece's own window
 const cap1=n=>n.replace(/(^|[ -])(?!(?:of|the|and|to) )([a-z])/g,(m,a,x)=>a+x.toUpperCase());
 function chips(i,all){const w=libOf(i),tr=w&&!w.x?tcols(w).flatMap(k=>w.p[k]):null;hash.pi=hash.pi||Object.fromEntries(D.perks.map((p,k)=>[low(p.n),k]).reverse());
  const l=(i.on||[]).map(h=>{const n=hash.p[h],m=hash.plug[h];
   if(n){const k=w?.p?.flat().find(x=>low(P(x).n)===n)??hash.pi[n];if(!all&&tr&&!tr.includes(k))return'';return k!=null?pk(k):`<span class="pn">${esc(cap1(n))}</span>`}
   if(m){if(/^Empty/.test(m[0]))return'';const x=D.mods.findIndex(d=>d.n===m[0]&&d.s===i.slot-3),s=SK.find(k=>m[0].endsWith(STAT[k]+' Mod'));return x<0?`<span class="pn">${s?xp('stat',s,'s'):''}<span>${esc(m[0])}</span></span>`:T('m',x,pn(xp('mod',x,'s'),esc(m[0])),'pn')}
   return hash.more[h]&&(all||i.x&&i.slot<3)?`<span class="pn">${esc(hash.more[h])}</span>`:''}).filter(Boolean);
  return l.length?`<div class="pks">${l.join('')}</div>`:''}
 // ---- the artifact each character has on
 const pix=(i,c='')=>i==null?'':`<i class="ic x px ${c}" aria-hidden="true" style="--x:${i%20};--y:${Math.floor(i/20)}"></i>`,artOn=a=>a.on.filter(h=>hash.ap[h]);
 function artHtml(c){const l=INV.arts.filter(a=>a.loc===c.id),on=l.find(a=>a.eq),r=l.filter(a=>!a.eq);if(!l.length)return'';
  return`<h3 style="margin-top:22px">Artifact</h3><section class="cs">${on?`<button class="con" data-pc="art" data-v="${on.id}">${pix(hash.art[on.h][1])}<span><b class="n">${esc(hash.art[on.h][0])}</b><span class="meta">${artOn(on).length} perk${artOn(on).length===1?'':'s'} on. See what they do</span></span></button><div class="pks">${artOn(on).map(h=>`<span class="pn">${pix(hash.ap[h][1],'s')}<span>${esc(hash.ap[h][0])}</span></span>`).join('')}</div>`:'<p class="help">No artifact on</p>'}${r.length?`<div class="bag" aria-label="Other artifacts">${r.map(a=>`<button data-pc="art" data-v="${a.id}" title="${esc(hash.art[a.h][0])}" aria-label="${esc(hash.art[a.h][0])}">${pix(hash.art[a.h][1],'m')}</button>`).join('')}</div>`:''}</section>`}
 function artBox(id){const a=INV.arts.find(a=>a.id===id);if(!a)return;const l=artOn(a);over(`<div class="wp">${pix(hash.art[a.h][1])}<div><h3 style="margin:0">${esc(hash.art[a.h][0])}</h3><span class="meta">Artifact, ${a.eq?'worn by':'on'} your ${esc(chName(chOf(a.loc)))}</span></div></div>${l.length?`<ul class="apl">${l.map(h=>`<li>${pix(hash.ap[h][1],'m')}<span><b>${esc(hash.ap[h][0])}</b>${esc(hash.ap[h][2])}</span></li>`).join('')}</ul>`:'<p style="margin-top:12px">No perks picked on this one yet.</p>'}<div class="acts">${a.eq?'':`<button class="go" data-pc="wearart" data-v="${a.id}">Equip on my ${esc(chName(chOf(a.loc)))}</button>`}<button data-pc="shut">Close</button></div>`,'Artifact')}
 // ---- loadouts saved in the game, as builds
 let wantLo=0;const exKey=b=>JSON.stringify([b.arm.map(a=>a?.m||''),b.mods]),loName=l=>hash.lo.n[l.n]||`Loadout ${l.i+1}`,loId=(c,l)=>`ig-${c.id}-${l.i}`,loSig=l=>JSON.stringify([l.n,l.items]);
 let idx=[];const allOf=()=>idx[0]===INV?idx[1]:(idx=[INV,new Map([...INV.items,...INV.subs,...INV.arts].map(i=>[i.id,i]))])[1];
 function fromLoad(cid,n){const c=chOf(cid),l=c.lo.find(l=>l.i===+n),L=l.items.map(x=>({i:allOf().get(x.id),p:x.p})).filter(x=>x.i),name=loName(l),q=/pvp|crucible|trials/i.test(name)?3:S.q===3?0:S.q,gone=l.items.length-L.length;
  const su=L.find(x=>hash.sub[x.i.h]),live=INV.subs.find(s=>s.loc===cid&&s.eq),kinds=su?hash.sub[su.i.h][2]:[],s=su?subNow({h:su.i.h,sockets:su.i.sockets.map((o,k)=>su.p[k]?{p:su.p[k],on:true}:{p:o.p,on:!/aspect|fragment/.test(kinds[k])})}):live?subNow(live):{aspect:[],fragment:[]};
  const g=L.filter(x=>x.i.slot!=null),ar=L.find(x=>hash.art[x.i.h]),nm=x=>x.p.map(h=>hash.plug[h]).filter(m=>m&&m[1].startsWith('enhancements.v2_')&&!/^Empty/.test(m[0])),ex=[[],[],[],[],[]],cnt={};
  const b={id:loId(c,l),kind:'build',n:name,c:CLS[c.c],e:EN[hash.sub[(su?.i||live)?.h]?.[1]]||'Prismatic',q,super:s.super||'',cls:s.class||'',melee:s.melee||'',gren:s.grenade||'',asp:s.aspect.filter(Boolean),frag:s.fragment.filter(Boolean),xa:'',w:['','',''],set:'',sc:2,set2:'',pr:'',arm:[],mods:{},got:{},ids:g.map(x=>x.i.id),pk:{},from:loSig(l),
   note:`Copied from your ${CLS[c.c]}’s ${name} loadout in the game.${gone?` ${gone} piece${gone>1?'s are':' is'} no longer on your account.`:''}`};
  g.forEach(x=>{const i=x.i;if(i.slot<3){const w=libOf(i);if(w){b.w[i.slot]=w.h;b.pk[i.id]=rollOf(w,{plugs:x.p},q).names}return}
   const k=i.slot-3,m=nm(x);ex[k]=m.map(m=>m[0]);b.mods[k]=m.filter(m=>m[1]!=='enhancements.v2_general').map(m=>m[0]);if(i.x)b.xa=exoOf(i)?.n||'';else if(setOf(i))cnt[setOf(i)]=(cnt[setOf(i)]||0)+1;
   const o=SK.map((s,j)=>[s,i.st[j]]).sort((a,c)=>c[1]-a[1]).map(z=>z[0]),a=Object.keys(ARCH).find(z=>ARCH[z]===o[0]+o[1]),st=m.find(m=>m[1]==='enhancements.v2_general'),key=st&&SK.find(s=>st[0].endsWith(STAT[s]+' Mod'))||'';b.arm[k]=a?{a,t:o[2],m:key,u:''}:{m:key}});
  const by=Object.entries(cnt).filter(z=>z[1]>1).sort((a,c)=>c[1]-a[1]);if(by[0]){b.set=by[0][0];b.sc=by[0][1]>3?4:2}if(by[1])b.set2=by[1][0];
  const[a,t]=archFor(b);b.arm=SLOT.map((_,k)=>b.arm[k]?.a?b.arm[k]:{a,t,m:b.arm[k]?.m||'',u:''});b.ex={k:exKey(b),m:ex};if(ar)b.art={id:ar.i.id,h:ar.i.h,plugs:ar.p.map(h=>hash.ap[h]?h:'')};return b}
 const unsaved=()=>INV.chars.flatMap(c=>c.lo.filter(l=>!items[loId(c,l)]).map(l=>[c.id,l.i]));
 function loads(c){const u=unsaved();return`<section class="b" id="ingame"><h3>In-game loadouts</h3>${c.lo.length?`<p class="help">These are the loadouts saved on your ${esc(chName(c))} in Destiny. Equip brings over any piece that isn’t on this character. Copy one to your builds to change it, track it and keep it, even if you replace it in the game.</p>${u.length>1?`<div class="acts" style="margin-bottom:14px"><button data-pc="loall">Copy ${u.length} loadouts from all characters to my builds</button></div>`:''}<div class="cards">${c.lo.map(l=>loCard(c,l)).join('')}</div>`:`<p>Your ${esc(chName(c))} has no loadouts saved in the game. Save one from the character screen in Destiny and it shows up here within about a minute.</p>`}</section>`}
 function loCard(c,l){const b=fromLoad(c.id,l.i),mine=items[b.id],v=`${c.id}.${l.i}`,g=b.ids.map(id=>allOf().get(id)).sort((x,y)=>x.slot-y.slot),gone=l.items.some(x=>!allOf().has(x.id)),guns=g.filter(i=>i.slot<3).map(nameOf);
  return`<div class="card"><div class="wp"><span class="loi">${pix(hash.lo.c[l.co])}${pix(hash.lo.i[l.ic])}</span><div><h3 style="margin:0">${esc(b.n)}</h3><span class="meta">${el(b.e)}${esc(b.e)}${b.super?`, ${esc(b.super)}`:''}</span></div></div><div class="bag">${g.map(i=>`<span title="${esc(nameOf(i))}">${icon(i,'m')}</span>`).join('')}${b.art?`<span title="${esc(hash.art[b.art.h][0])}">${pix(hash.art[b.art.h][1],'m')}</span>`:''}</div><p>${[b.xa&&`<b>${esc(b.xa)}</b>`,guns.map(esc).join(', ')].filter(Boolean).join(' with ')}</p>${gone?'<span class="meta">Some of its pieces are no longer on your account.</span>':''}
   <div class="acts"><button data-pc="equip" data-k="l" data-v="${v}">Equip</button>${!mine?`<button data-pc="losave" data-v="${v}">Copy to my builds</button>`:`<button data-act="openb" data-id="${esc(b.id)}">Open my copy</button>${mine.from!==b.from?`<button data-pc="losave" data-v="${v}">Update my copy</button>`:''}`}</div></div>`}
 const loSave=v=>{const b=fromLoad(...v);b.at=Date.now();save(b.id,clone(b))};
 let SP=null;
 const slotRows=()=>{const c=me(),t=SP.t.toLowerCase().trim(),l=INV.items.filter(i=>i.slot===SP.s&&i.loc!==c.id&&(SP.s<3||i.c===c.c)&&(!t||(nameOf(i)+' '+about1(i)).toLowerCase().includes(t))).sort((a,b)=>b.x-a.x||(judged(b)?.s||0)-(judged(a)?.s||0)||nameOf(a).localeCompare(nameOf(b)));
  return l.slice(0,60).map(i=>`<button class="row" data-pc="item" data-v="${i.id}"><span class="wp">${icon(i,'m')}<span><b class="n">${esc(nameOf(i))}</b><span class="meta">${esc(i.eq?'Worn by '+whereIs(i):i.loc==='vault'?'In the vault':'On '+whereIs(i))}</span></span></span><span class="meta">${esc(about1(i))}${verd(i)?`<br><b>${verd(i)}</b>`:''}</span></button>`).join('')+(l.length>60?`<p class="help">${l.length-60} more. Search to narrow it down.</p>`:l.length?'':'<p>Nothing here matches.</p>')};
 function slotBox(s){SP={s:+s,t:''};over(`<h3>${SL(s)} for your ${esc(chName(me()))}</h3><input id="spq" placeholder="Search by name, perk or set" aria-label="Search"><div id="spl" style="margin-top:12px">${slotRows()}</div><div class="acts"><button data-pc="shut">Close</button></div>`,'Choose a piece')}
 // what's happening with your changes, on every page
 function jobs(){const L=(st.jobs||[]).filter(j=>!(E?.sent===j.id&&showing()));
  (st.jobs||[]).forEach(j=>{if(j.phase!=='done'||seenJobs.has(j.id))return;seenJobs.add(j.id);if(j.failed||j.problems.length||j.notes.length){if(j.quietly||E?.sent===j.id&&showing())hidJobs.add(j.id)}else{hidJobs.add(j.id);if(!(E?.sent===j.id&&showing()))toast(`${j.name}: done`)}});
  const l=L.filter(j=>!hidJobs.has(j.id));let u=document.querySelector('#pcjobs');if(!l.length){u?.remove();return}if(!u){u=document.createElement('div');u.id='pcjobs';u.setAttribute('role','status');document.querySelector('header').after(u)}
  u.innerHTML=l.map(j=>`<div><span><b>${esc(j.name)}:</b> ${j.phase==='waiting'?'goes on by itself when you leave the activity.':j.phase==='done'?esc([j.failed,...j.problems,...j.notes].filter(Boolean).join(' ')):esc(j.text)+'…'}</span><button data-pc="${j.phase==='done'?'hidejob':'stop'}" data-v="${j.id}">${j.phase==='done'?'Dismiss':'Stop'}</button></div>`).join('')}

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
 return{page,panel,eq,chars}})();
