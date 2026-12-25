// The PC version's sign-in page and Bungie gear sync. tools/build_site.py puts this at the top of app.js, whose helpers it uses once the page is up.
const PC=(()=>{const H=self.pcHost;let st={},msg='',err='',hash=null,edit=false;
 const seen=()=>store.get('pc-seen',false),who=()=>store.get('pc-who',null);
 // Saving a file uses the browser's own download, since this isn't running inside Claude
 self.claude={use:async n=>n==='downloads'?{save:async r=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([r.data],{type:'text/plain'}));a.download=r.filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}}:null};

 // Turn Bungie's item numbers into the same short strings the DIM import saves
 function convert(items,h){const w=[],a=[];let miss=0;
  for(const i of items){const t=h.t[i.h];
   if(t===0){const x=WH[h.w[i.h]];if(!x){miss++;continue}const s=new Set(i.plugs.map(p=>h.p[p]).filter(Boolean));
    w.push(x.h+'~'+(x.x?'':x.p.map(c=>c.filter(k=>s.has(low(P(k).n))).join('.')).join('/'))+'~'+(i.locked?'L':'')+(i.crafted?'C':''))}
   else if(t===1){const x=h.a[i.h];if(x)a.push(x)}}
  return{w,a:[...new Set(a)],miss}}
 // hashes.json keeps numbers as text; the library stores some armour numbers as numbers
 const fix=l=>{const m={};D.exotics.forEach(x=>m[x.h]=x.h);D.sets.forEach(s=>s.p.forEach(p=>m[p.h]=p.h));return l.map(x=>m[x]).filter(x=>x!=null)};
 async function take(g){hash=hash||await(await fetch('hashes.json')).json();const r=convert(g.items,hash);
  putInv({t:'w',l:r.w});putInv({t:'a',l:fix(r.a)});store.set('pc-who',{n:g.name,at:g.at});
  msg=`${r.w.length.toLocaleString()} guns and ${r.a.length.toLocaleString()} different exotic or set armour pieces brought in.${r.miss?` ${r.miss.toLocaleString()} guns aren’t in this library, so they’re left out.`:''}`}

 async function set(s){if(!s)return;const{gear:g,error,...rest}=s;st=rest;if(error)err=error;else if(g||st.busy||st.waiting)err='';
  if(g){await up;try{await take(g)}catch(e){err='Your gear arrived but couldn’t be read. Try updating again.'}}
  head();if(ready&&(cur()==='signin'||cur()==='gear'||g&&/^(farm|builds|weapons)$/.test(cur())))redraw()}
 const head=()=>{const a=document.querySelector('#acct');a.textContent=st.signedIn?who()?.n||'Signed in':who()?'Sign in again':'Sign in';cur()==='signin'?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');
  let u=document.querySelector('#upd');if(st.update&&!u){u=document.createElement('div');u.id='upd';u.setAttribute('role','status');u.innerHTML=`<span>Version ${esc(st.update)} is ready.</span><button class="go" data-pc="restart">Restart to update</button>`;document.querySelector('header').after(u)}};
 const note=()=>(err?`<p class="pcerr" role="alert">${esc(err)}</p>`:'')+(msg&&!err?`<p class="pcok" role="status">${esc(msg)}</p>`:'');
 const last=()=>who()?`<p class="help">Last updated ${new Date(who().at).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})} from ${esc(who().n)}’s account.</p>`:'';
 const acts=()=>st.busy?'<p role="status"><b>Fetching your guns and armour from Bungie…</b></p>':
  st.signedIn?'<div class="acts"><button class="go" data-pc="sync">Update my gear</button><button data-pc="seegear">See what I own</button><button data-pc="out">Sign out</button></div>':
  st.waiting?'<p role="status"><b>Finish signing in on the Bungie page in your browser.</b> When it asks to open D2 Mainframe, allow it.</p><div class="acts"><button data-pc="in">Open the page again</button></div>':
  '<div class="acts"><button class="go" data-pc="in">Sign in with Bungie</button></div>';
 const setup=()=>`<p class="big">This copy isn’t registered with Bungie yet.</p><p>Bungie gives each app its own key. Create an app on <a href="https://www.bungie.net/en/Application" target="_blank" rel="noopener">Bungie’s application page</a> with OAuth Client Type set to Public and this Redirect URL:</p><p><code>d2mainframe://signin</code></p><form id="pckeys"><label>API Key<input name="apiKey" autocomplete="off" spellcheck="false" required></label><label>OAuth client_id<input name="clientId" inputmode="numeric" autocomplete="off" required></label><div class="acts"><button class="go">Save</button></div></form>`;
 function page(){const on=st.signedIn,need=!st.ready||edit;document.querySelector('#main').innerHTML=`<div class="si"><div><h2>${on?`Signed in as ${esc(who()?.n||'Guardian')}`:'Sign in with Bungie'}</h2>${note()}${need?setup():`<p class="big">${on?'Your guns and armour are in the app. Update after a play session to bring in new drops.':'Bring in every gun and armour piece you own, then see what to keep, what to dismantle and what to farm next.'}</p>${acts()}${last()}${st.builtIn?'':'<p><button class="txt" data-pc="edit">Change the Bungie key</button></p>'}`}${on||who()?'':'<div class="acts"><button data-pc="skip">Use it without signing in</button></div>'}</div>
  <aside><h3>What signing in does</h3><ul><li>You sign in on Bungie’s own website, with Steam, PlayStation, Xbox or whichever account you play on. This app never sees your password.</li><li>It reads your vault, characters and gear. It can’t move, dismantle or change anything.</li><li>Your gear list stays on this PC.</li><li>Bungie’s permission lasts about an hour. After that you sign in again to update, and the gear you already brought in stays.</li></ul><p class="help">Version ${esc(st.version)}. New versions arrive by themselves.</p></aside></div>`;head()}
 const panel=n=>`<div class="pan"><h3>${n?'Update from Bungie':'Bring in your guns and armour'}</h3>${note()}${st.ready?acts()+last():'<div class="acts"><button class="go" data-pc="go">Set up Bungie sign-in</button></div>'}</div>`;

 const does={async in(){err='';msg='';await set(await H.signIn())},async sync(){err='';msg='';await set(await H.sync())},async out(){msg='';await set(await H.signOut());redraw()},
  skip(){store.set('pc-seen',true);location.hash='weapons'},seegear(){S.gv='own';location.hash='gear'},go(){location.hash='signin'},edit(){edit=true;page()},restart(){H.restart()}};
 document.addEventListener('click',e=>{const b=e.target.closest('[data-pc]');if(b)does[b.dataset.pc]?.()});
 document.addEventListener('submit',async e=>{if(e.target.id!=='pckeys')return;e.preventDefault();const f=new FormData(e.target),s=await H.setKeys({apiKey:f.get('apiKey'),clientId:f.get('clientId')});if(s.error){const p=document.createElement('p');p.className='pcerr';p.setAttribute('role','alert');p.textContent=s.error;e.target.querySelector('.pcerr')?.remove();e.target.prepend(p);return}edit=false;err='';await set(s)});
 addEventListener('hashchange',()=>setTimeout(head));
 // wait for the library to load before touching it
 const up=new Promise(r=>{const t=setInterval(()=>{try{if(ready){clearInterval(t);r()}}catch{}},50)});
 H.onChange(set);
 up.then(async()=>{st=await H.status();if(!seen()&&!who()&&!location.hash.slice(1))location.hash='signin';if(cur()==='signin')redraw();head();if(st.signedIn)set(await H.sync())});
 return{page,panel}})();
