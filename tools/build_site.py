# Make the PC copy of the roll library: copies the web app's site folder, patches in the sign-in page,
# bundles the font, and writes hashes.json (every Bungie item number -> the entry in this library).
# usage: python3 -I tools/build_site.py SITE_DIR ITEMS_JSON OUT_DIR
import json,re,sys,os,io,shutil,time,hashlib,importlib.util,tempfile,urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
src,items,out=sys.argv[1:4]
here=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
shutil.rmtree(out,ignore_errors=True);shutil.copytree(src,out)
rd=lambda f:open(os.path.join(out,f),encoding='utf-8').read()
def wr(f,t):open(os.path.join(out,f),'w',encoding='utf-8').write(t)
def patch(t,old,new):
    if t.count(old)!=1:raise SystemExit(f'The web app changed: expected exactly one of {old!r}, found {t.count(old)}')
    return t.replace(old,new)
js=rd('app.js')
js=patch(js,'farm,activity}[h]||weapons)()','farm,activity,signin:()=>PC.page(),characters:()=>PC.chars(),home:()=>PC.home(),weekly:()=>WK.page()}[h]||weapons)()')
js=patch(js,'gear|about|editor|activity)$/.test(h);p.innerHTML','gear|about|editor|activity|signin|characters|weekly|home)$/.test(h);p.innerHTML')
js=patch(js,'<button data-act="copyb">Copy as text</button>','${PC.eq(\'e\',0)}${items[b.id]?`<button data-pc="bpage" data-v="s${esc(b.id)}">See its page</button>`:\'\'}<button data-act="copyb">Copy as text</button>')
js=patch(js,"'activities','week']","'activities','week','gunmods','artifacts','find']")
# the Armour page opens with a search over every set and piece (app/ui/armour.js), and its tabs keep their class and slot filters
js=patch(js,"old:'Older armour'}[v]}</h2><div class=\"seg\">","old:'Older armour'}[v]}</h2>${AR.bar()}<div class=\"seg\">")
js=patch(js,"${v==='guide'?'':`<div class=\"filters\"><input id=\"aq\" type=\"search\" aria-label=\"Search armour\" placeholder=\"Search a name or effect\" value=\"${esc(S.ar.t||'')}\">","${`<div class=\"filters\" id=\"af\">")
js=patch(js,"${v==='sets'?'':`<select id=\"a-s\"","${`<select id=\"a-s\"")
js=patch(js,"function alist(){const v=","function alist(){if(AR.find())return;const v=")
js=patch(js," arv(){S.ar={...S.ar,v:d.v,t:''};"," arp(){AR.pick(d.v)},arx(){AR.clear()},arv(){S.ar={...S.ar,v:d.v,t:'',p:''};")
js=patch(js,"location.hash.slice(1)||'weapons'","location.hash.slice(1)||'home'")
js=patch(js,"purp();$('#back').hidden=","purp();PC.look(h);$('#back').hidden=")
js=patch(js,'Saved on this device only. Sign in to Claude to sync.','Saved on this PC.')
js=patch(js,'This app can’t sign in to Bungie itself. Destiny Item Manager (DIM) can, and it lets you download everything you own as a file that this app reads.','Destiny Item Manager (DIM) lets you download everything you own as files that this app reads. Signing in with Bungie shows more, because these files have no moves, mods or armour stats.')
js=patch(js,'weapons and is checked for changes every Wednesday morning.','weapons. This PC version holds the data it was built with, and newer data arrives when the app updates itself.')
# the guns and armour you own can be moved and equipped from their own pages
js=patch(js,"$('#main').innerHTML=head+`<div class=\"two\">","$('#main').innerHTML=head+PC.copies(h)+`<div class=\"two\">")
js=patch(js,'<details><summary>Where it drops: ${esc(x.src)}</summary>','${PC.ownA(x.h)}<details><summary>Where it drops: ${esc(x.src)}</summary>')
js=patch(js,'<span class="meta">${p.c}</span></span></div>`).join(\'\')}</details>','<span class="meta">${p.c}</span></span></div>${PC.ownA(p.h)}`).join(\'\')}</details>')
# where each gun is: kept in the saved list, read from DIM's Owner column too, and shown wherever the app says you own a gun
js=patch(js,"{const[h,c,f]=z.split('~');if(!WH[h])return;","{const[h,c,f,at]=z.split('~');if(!WH[h])return;")
js=patch(js,"x.split('.').map(Number):[]),f:f||''})}","x.split('.').map(Number):[]),f:f||'',o:at||''})}")
js=patch(js,"(/crafted/i.test(r[at('crafted')]||'')?'C':''))}","(/crafted/i.test(r[at('crafted')]||'')?'C':'')+PC.csvAt(r[at('owner')],r[at('equipped')]))}")
js=patch(js,'${own().w[w.h]?`<span class="src c">You own ${own().w[w.h].length}</span>`:\'\'}','${PC.have(w.h)}')
js=patch(js,'${w.a}</span>${dropAt(w)}<span class="best">','${w.a}</span>${dropAt(w)}${PC.have(w.h)}<span class="best">')
# My gear is our own (app/ui/gear.js). The web app's page still draws saved drops and the DIM wish list
a,b='if(o.n){const l=owned(),',"so they have no verdict.</p>`:''}`}"
if js.count(a)!=1 or js.count(b)!=1:raise SystemExit('The web app changed: the list of owned guns moved')
js=js[:js.index(a)]+js[js.index(b)+len(b):]
js=patch(js,"function gear(){const l=list('roll'),v=S.gv||'',","function gear(){GEAR.page()}\nfunction gear0(){const l=list('roll'),v=S.gv==='wish'?'wish':'',")
i=js.index("seg=`<div class=\"seg\">${[['','Saved drops'],['own','What I own'],['wish','DIM wish list']]");j=js.index("join('')}</div>`;",i)+len("join('')}</div>`;")
js=js[:i]+'seg=`<div class="cbar"><h2>My gear</h2>${GEAR.tabs()}</div>`;'+js[j:]
js=patch(js,"<h2>${v==='own'?'What I own':'DIM wish list'}</h2>${seg}${v==='own'?ownView():wishView()}","${seg}${wishView()}")
js=patch(js,'<h2>My gear</h2>${seg}','${seg}')
js=patch(js,"return{s:p[b][0],q:b,sel:p[b][1]}}","return{s:p[b][0],q:b,sel:p[b][1],p}}")
js=patch(js,'gv:S.gv,wv:S.wv,w:S.w,ar:S.ar,bc:S.bc,b:S.b})','gv:S.gv,wv:S.wv,w:S.w,ar:S.ar,bc:S.bc,b:S.b,g:S.g,bq:S.bq,be:S.be,wk:S.wk})')
# searching the weapons: the words of each gun are put together once, not on every key
js=patch(js,"(w.n+' '+w.t+' '+w.f+' '+(w.src||'')).toLowerCase().includes(t)||w.p.some(c=>c.some(i=>P(i).n.toLowerCase()===t))",'PC.wtext(w).includes(t)||PC.wperk(w,t)')
# each piece of artwork is its own small file, so only what's on screen is loaded and kept in memory
js=patch(js,"background-image:url(art-${Math.floor(i/20)}.webp);--x:${i%4};--y:${Math.floor(i%20/4)}","background-image:url(art/${i}.webp)")
# armour mods: every starter build has its own, they're listed with the build, and picking a build brings them along
js=patch(js,'arm:[],mods:{},got:{},note:p.how}','arm:[],mods:PC.modsOf(p),art:BP.artOf(p),got:{},note:p.how}')
js=patch(js,'b.asp=[...p.asp];b.frag=[...p.frag];const e=exo(b)','b.asp=[...p.asp];b.frag=[...p.frag];b.mods=PC.modsOf(p);b.art=BP.artOf(p);const e=exo(b)')
# weapon mods: on each gun's page, and with each gun in the build maker
js=patch(js,'<div class="cols">${tr}</div>${v}','<div class="cols">${tr}</div>${PC.gmod(w)}${v}')
js=patch(js,"</span>`:'<b>Empty</b>'}<div class=\"acts\"","</span>${PC.edGun(b,w)}`:'<b>Empty</b>'}<div class=\"acts\"")
js=patch(js,'<details><summary>Armour mods</summary>','${PC.edMods(b)}<details><summary>Choose the mods yourself</summary>')
js=patch(js,"${b.set2}`:''),'Stats: '+","${b.set2}`:''),PC.modText(b),BP.text(b),'Stats: '+")
js=patch(js,'<div class="acts"><button class="go" data-act="useact"','${PC.modBox(b)}<div class="acts"><button class="go" data-act="useact"')
# app.js keeps everything inside one { } block, so the sign-in code goes at the top of that block
if js.count('\n{\n')+js.startswith('{\n')!=1:raise SystemExit('The web app changed: no single opening block')
# the Builds tab is our own: a card for each build, which opens a page with everything about it
a,b='function builds(){const m=','\nconst blank=()=>'
if js.count(a)!=1 or js.count(b)!=1:raise SystemExit('The web app changed: the Builds tab moved')
js=js[:js.index(a)]+'const builds=()=>BP.list();'+js[js.index(b):]
js=patch(js,"if(h.startsWith('gun-'))weapon(h.slice(4));else if","if(h.startsWith('gun-'))weapon(h.slice(4));else if(h.startsWith('build-'))BP.page(decodeURIComponent(h.slice(6)));else if")
js=patch(js,r"/^(editor|activity|act-\d+)$/.test(h)?'builds'",r"/^(editor|activity|act-\d+|build-.+)$/.test(h)?'builds'")
js=patch(js,'!/^(gun-|editor|act)/.test(h)','!/^(gun-|editor|act|build-)/.test(h)')
js=patch(js,'editor|activity|signin|characters|weekly|home)$/.test(h);p.innerHTML','editor|activity|signin|characters|weekly|home|builds|build-.+)$/.test(h);p.innerHTML')
js=patch(js,"/^(editor|activity)$/.test(was)?'builds'","/^(editor|activity|build-.+)$/.test(was)?'builds'")
js=patch(js,'<section class="b"><label>Notes and how to play it','${BP.edArt(b)}<section class="b"><label>Notes and how to play it')
js=patch(js,'<h3>${c}: ${esc(p.n)}</h3>','<h3><a href="#build-a${i}-${c}">${c}: ${esc(p.n)}</a></h3>')
js=patch(js,'data-act="nextact" data-i="${i}" data-c="${c}">Try another</button>','data-pc="bpage" data-v="a${i}-${c}">See the full build</button><button data-act="nextact" data-i="${i}" data-c="${c}">Try another</button>')
i=0 if js.startswith('{\n') else js.index('\n{\n')+1
js=js[:i+2]+''.join(open(os.path.join(here,'app','ui',f),encoding='utf-8').read() for f in('pc.js','builds.js','gear.js','week.js','armour.js'))+js[i+2:]
wr('app.js',js)
h=rd('index.html')
h=patch(h,'<link rel="stylesheet" href="style.css">','<link rel="stylesheet" href="style.css"><link rel="stylesheet" href="pc.css">')
h=patch(h,'<a id="abt" href="#about">About</a>','<a id="abt" href="#about">About</a><a id="acct" href="#signin">Sign in</a><span id="ver" title="The version of the app you’re on"></span>')
h=re.sub(r'<meta name="claude:search"[^>]*>\n?','',h)
h=patch(h,'<a href="#gear">','<a href="#characters"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3.500-8 8-8s8 3 8 8"/></svg>Characters</a>\n<a href="#weekly"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8.500 15l2.500 2.500 4.500-4.500"/></svg>Weekly</a>\n<a href="#gear">')
h=patch(h,'Back</button>','Back</button><a id="hm" href="#home" aria-label="Home" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-8 9 8M6 9v11h12V9"/></svg><span>Home</span></a>')
h=patch(h,'<h1>Roll library</h1>','<h1>D2 Mainframe</h1>')
h=patch(h,'<title>Destiny 2 roll library</title>','<title>D2 Mainframe</title>')
h,n=re.subn(r'<link rel="stylesheet" href="https://fonts[^>]*>','<link rel="stylesheet" href="font.css">',h)
if n!=1:raise SystemExit('font link not found')
wr('index.html',h)
AR=json.loads(rd('art.json'));sheets={};os.makedirs(os.path.join(out,'art'))
for i in sorted(set(AR.values())):
    n=i//20
    if n not in sheets:sheets={n:Image.open(os.path.join(out,f'art-{n}.webp')).convert('RGB')}
    s=sheets[n];w,h1=s.size[0]//4,s.size[1]//5;x,y=i%4,i%20//4
    s.crop((x*w,y*h1,x*w+w,y*h1+h1)).save(os.path.join(out,'art',f'{i}.webp'),quality=84,method=4)
for f in os.listdir(out):
    if re.fullmatch(r'art-\d+\.webp',f):os.remove(os.path.join(out,f))
shutil.copy(os.path.join(here,'app','ui','pc.css'),out)
# font, kept in the app so it works offline
# a server's short hiccup is tried again rather than ending the build
def get(u):
    for wait in(2,5,15,0):
        try:return urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'}),timeout=60).read()
        except OSError as e:
            if not wait or 400<=getattr(e,'code',500)<500:raise
            time.sleep(wait)
css=get('https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@85..115,400..700&display=swap').decode()
for i,u in enumerate(dict.fromkeys(re.findall(r'url\((https[^)]+)\)',css))):
    open(os.path.join(out,f'archivo-{i}.woff2'),'wb').write(get(u));css=css.replace(u,f'archivo-{i}.woff2')
wr('font.css',css)
# item numbers
I=json.load(open(items,encoding='utf-8'));J=lambda f:json.loads(rd(f+'.json'))
# each starter build's mods. A piece holds 10 energy and the stat mod takes 3, so what the game no longer has, or no longer fits, is left off
MODS=json.load(open(os.path.join(here,'tools','build_mods.json'),encoding='utf-8'));COST={(m['s'],m['n']):m['e'] for m in J('mods')};PS=J('presets')
for p in PS:
    m=MODS.pop(p['c']+'|'+p['n'],None)
    if not m:print('WARNING: no armour mods for the starter build',p['c'],p['n']);continue
    p['md'],p['ms'],p['mw']=[],m['src'],m['why']
    for s,l in enumerate(m['m']):
        fit=[]
        for n in l:
            if (s,n) in COST and len(fit)<3 and sum(COST[s,x] for x in fit)+COST[s,n]<=7:fit.append(n)
            else:print('WARNING: left',n,'off',p['c'],p['n'])
        p['md'].append(fit)
if MODS:print('WARNING: armour mods for builds that no longer exist:',', '.join(MODS))
wr('presets.json',json.dumps(PS,ensure_ascii=False,separators=(',',':')))
low=lambda n:re.sub(r'^enhanced ','',re.sub(r' enhanced$','',(n or '').strip().replace('’',"'").replace('‘',"'"),flags=re.I),flags=re.I).strip().lower()
strip=lambda n:re.sub(r' \((Adept|Timelost|Harrowed)\)$','',n or '').strip()
W,byn={},{}
for w in J('weapons'):
    k=low(strip(w['n']))
    if k not in byn or (byn[k].get('old') and not w.get('old')):byn[k]=w
    for x in[w['h'],*(w.get('o')or[])]:W[str(x)]=str(w['h'])
A,an={},{}
CLS=['Titan','Hunter','Warlock']
for x in J('exotics'):A[str(x['h'])]=str(x['h']);an[(low(x['n']),x['c'])]=str(x['h'])
for s in J('sets'):
    for p in s['p']:A[str(p['h'])]=str(p['h']);an[(low(p['n']),p['c'])]=str(p['h'])
names={low(p['n']) for p in J('perks')}|{low(n) for x in J('exotics') for q in x.get('br')or[] for n in q};P={}
for k,v in I.items():
    n=v.get('displayProperties',{}).get('name','');t=v.get('itemType')
    if t==3 and k not in W and low(strip(n)) in byn:W[k]=str(byn[low(strip(n))]['h'])
    elif t==2 and k not in A and v.get('classType') in(0,1,2):
        x=an.get((low(n),CLS[v['classType']]))
        if x:A[k]=x
    elif v.get('plug') and low(n) in names:P[k]=low(n)
# where each piece goes: slot 0-2 guns, 3-7 armour, +8 if exotic, +16 for each class (Titan 0, Hunter 1, Warlock 2, any 3)
BUCKET={1498876634:0,2465295065:1,953998645:2,3448274439:3,3551918588:4,14239492:5,20886954:6,1585787867:7}
IT,NM={},{}
for k,v in I.items():
    s=BUCKET.get((v.get('inventory')or{}).get('bucketTypeHash'))
    if v.get('itemType') in(2,3) and s is not None:
        IT[k]=s+8*(v['inventory'].get('tierType')==6)+16*min(v.get('classType',3),3);NM[k]=v['displayProperties'].get('name','')
# subclasses, and every ability, aspect, fragment and armour mod that can go in a socket: [name, category, energy cost, stats it adds]
KIND={'supers':'super','class_abilities':'class','melee':'melee','grenades':'grenade','aspects':'aspect','totems':'aspect','fragments':'fragment','trinkets':'fragment','movement':'jump'}
ELEM={2:'arc',3:'solar',4:'void',6:'stasis',7:'strand',1:'prism'};STATS=[2996146975,392767087,1943323491,1735777505,144602215,4244567218]
cat=lambda h:((I.get(str(h))or{}).get('plug')or{}).get('plugCategoryIdentifier','')
SUBS,PL,EMPTY,CAP={},{},{},{} # CAP: how many fragment slots each aspect opens
for k,v in I.items():
    if v.get('itemType')==16 and v.get('classType') in(0,1,2) and v.get('sockets'):
        ks=[KIND.get(cat(s.get('singleInitialItemHash')).split('.')[-1],'') for s in v['sockets']['socketEntries']]
        for i,x in enumerate(['class','jump','super','melee','grenade']):
            if ks[i] not in('',x):raise SystemExit(f'Subclass {k} has its abilities in a new order')
            ks[i]=x
        SUBS[k]=[v['classType'],ELEM[v['talentGrid']['hudDamageType']],ks]
    c=cat(k)
    if (c.split('.')[-1] in KIND and c.count('.')>=1) or c.startswith('enhancements.v2_'):
        st=[sum(x['value'] for x in v.get('investmentStats')or[] if x['statTypeHash']==s and not x.get('isConditionallyActive')) for s in STATS]
        PL[k]=[v['displayProperties'].get('name',''),c,(v['plug'].get('energyCost')or{}).get('energyCost',0),*([st] if any(st) else [])]
        if KIND.get(c.split('.')[-1])=='aspect' and not PL[k][0].startswith('Empty'):
            CAP[k]=next((x['value'] for x in v.get('investmentStats')or[] if x['statTypeHash']==2223994109),0)
            if not CAP[k]:raise SystemExit(f'{PL[k][0]} has no fragment slots in the game data')
    if v.get('itemType')==2:
        for s in (v.get('sockets')or{}).get('socketEntries',[]):
            h=s.get('singleInitialItemHash')
            if cat(h).startswith('enhancements.v2_') and I[str(h)]['displayProperties'].get('name')=='Empty Mod Socket':EMPTY.setdefault(cat(h),{}).setdefault(str(h),0);EMPTY[cat(h)][str(h)]+=1
EMPTY={c:max(x,key=x.get) for c,x in EMPTY.items()}
if len(SUBS)<18 or not {'enhancements.v2_general','enhancements.v2_head'}<=set(EMPTY):raise SystemExit('Subclasses or mods are missing from the game data')
for a in J('abilities'):
    if not any(p[0]==a['n'] and KIND.get(p[1].split('.')[-1])==a['k'] for p in PL.values()):raise SystemExit(f"No game item for {a['n']}")
# what else can be on a piece: exotic traits, archetypes, frames, weapon mods, catalysts and tuning
MORE=re.compile(r'^(intrinsics|origins|build_perk|enhancements\.(?!v2_)|core\.gear_systems\.armor_tiering\.plugs\.tuning|v\d+\.?weapon\.mod_(?!empty|confetti)|v\d+\.exotic\.weapon\.masterwork)')
MO={k:v['displayProperties']['name'] for k,v in I.items() if MORE.match(cat(k)) and k not in P and v['displayProperties'].get('name') and not re.match(r'Empty |Locked |Default |Upgrade ',v['displayProperties']['name'])}
# Tier 5 armour's tuning choices. Which of them fit a piece comes from Bungie with the piece itself
TU={k:v['displayProperties']['name'] for k,v in I.items() if cat(k)=='core.gear_systems.armor_tiering.plugs.tuning.mods'}
if len(TU)<20:raise SystemExit('Tuning is missing from the game data')
# Bungie's files never change under the same name, so keep what was downloaded for the next run
def keep(u):
    d=os.path.join(tempfile.gettempdir(),'d2-build-cache');os.makedirs(d,exist_ok=True);f=os.path.join(d,hashlib.sha1(u.encode()).hexdigest())
    if not os.path.exists(f):
        b=get(u);open(f+'.part','wb').write(b);os.replace(f+'.part',f)
    return open(f,'rb').read()
# artifacts and in-game loadouts: their names, what the perks do, and one sheet of their icons
BN='https://www.bungie.net';paths=json.loads(get(BN+'/Platform/Destiny2/Manifest/'))['Response']['jsonWorldComponentContentPaths']['en']
DEF=lambda n:json.loads(keep(BN+paths[f'Destiny{n}Definition']));SP=DEF('SandboxPerk')
pix=[];px=lambda u:None if not u else pix.index(u) if u in pix else pix.append(u) or len(pix)-1
ART={k:[v['displayProperties']['name'],px(v['displayProperties'].get('icon'))] for k,v in I.items() if (v.get('inventory')or{}).get('bucketTypeHash')==1506418338 and v['displayProperties'].get('name') and any(cat(s.get('singleInitialItemHash'))=='artifact_perks' for s in (v.get('sockets')or{}).get('socketEntries',[]))}
told=lambda v:v['displayProperties'].get('description') or next((d for p in v.get('perks')or[] if (d:=SP.get(str(p['perkHash']),{}).get('displayProperties',{}).get('description'))),'')
AP={k:[v['displayProperties']['name'],px(v['displayProperties'].get('icon')),re.sub(r'\s+',' ',re.sub(r'\[[^\]]*\] ?|[\ue000-\uf8ff]','',told(v))).strip()] for k,v in I.items() if cat(k)=='artifact_perks' and v['displayProperties'].get('name') and 'Empty' not in v['displayProperties']['name']}
AE=next(k for k,v in I.items() if cat(k)=='artifact_perks' and v['displayProperties'].get('name')=='Empty Artifact Mod')
LO={'n':{k:v['name'] for k,v in DEF('LoadoutName').items() if v.get('name')},'i':{k:px(v['iconImagePath']) for k,v in DEF('LoadoutIcon').items() if v.get('iconImagePath')},'c':{k:px(v['colorImagePath']) for k,v in DEF('LoadoutColor').items() if v.get('colorImagePath')}}
if len(ART)<7 or len(AP)<100 or not all(LO.values()):raise SystemExit('Artifacts or loadout names are missing from the game data')
# the artifact each starter build wears, and what the build maker offers: seven slots, two for tier 1 perks, three for tiers 1 and 2, two for any
AB=json.load(open(os.path.join(here,'tools','build_arts.json'),encoding='utf-8'));PSD=DEF('PlugSet');AD={'a':{},'p':{},'r':{},'checked':AB['checked']}
for k,(n,ic) in ART.items():
    s=[str(x.get('reusablePlugSetHash')) for x in I[k]['sockets']['socketEntries']][:7]
    if not(s[0]==s[1] and s[2]==s[3]==s[4] and s[5]==s[6]):raise SystemExit(f'{n} no longer has its perk slots in the usual order')
    l=[[str(x['plugItemHash']) for x in PSD[z]['reusablePlugItems'] if str(x['plugItemHash']) in AP] for z in(s[0],s[2],s[5])]
    if not set(l[0])<set(l[1])<set(l[2]):raise SystemExit(f'{n} no longer has its perks in tiers')
    said=I[k]['displayProperties'].get('description','');lst=lambda w:[x for x in re.findall(r'\[([^\]]+)\]',(re.findall(w+r':(.*)',said)+[''])[0]) if x not in('Kill','Special Grenade Launcher')]
    AD['a'][k]={'n':n,'i':ic,'t':[l[0],[x for x in l[1] if x not in l[0]],[x for x in l[2] if x not in l[1]]],'e':lst('Elements'),'w':lst('Weapons')}
    low2={AP[x][0].lower():x for x in l[2]};AD['r'][k]={}
    for r,names in AB['tiers'].get(n,{}).items():
        for x in names:
            if x.lower() in low2:AD['r'][k][low2[x.lower()]]=r
            else:print('WARNING: the Aegis tier for',x,'is for a perk no longer on',n)
    for x in l[2]:AD['p'][x]=[*AP[x],*([AB['bugs'][AP[x][0]]] if AP[x][0] in AB['bugs'] else [])]
AN={v['n']:k for k,v in AD['a'].items()};left=dict(AB['builds'])
for p in PS:
    m=left.pop(p['c']+'|'+p['n'],None)
    if not m or m['a'] not in AN:print('WARNING: no artifact for the starter build',p['c'],p['n']);continue
    t=AD['a'][AN[m['a']]]['t'];got=[]
    for j,n in enumerate(m['p']):
        h=next((x for x in sum(t[:[1,1,2,2,2,3,3][j]],[]) if AP[x][0]==n),'')
        if n and(not h or h in got):print('WARNING: left',n,'off the artifact for',p['c'],p['n']);h=''
        got.append(h)
    p['art']={'h':AN[m['a']],'p':got,'why':m['why'],'src':m['src']}
if left:print('WARNING: artifacts for builds that no longer exist:',', '.join(left))
wr('presets.json',json.dumps(PS,ensure_ascii=False,separators=(',',':')));wr('artifacts.json',json.dumps(AD,ensure_ascii=False,separators=(',',':')))
# home page: who sells guns, which vendor a sub-menu belongs to, what things cost, and activity names
VD=DEF('Vendor');vn=lambda v:(v.get('displayProperties')or{}).get('name','');up={}
for k,v in VD.items():
    for x in v['itemList']:
        p=((I.get(str(x['itemHash']))or{}).get('preview')or{}).get('previewVendorHash')
        if p and str(p)!=k and vn(v):up.setdefault(str(p),k)
XUR='2190858386';sells={k for k,v in VD.items() if vn(v) and any(str(x['itemHash']) in IT and IT[str(x['itemHash'])]&7<3 for x in v['itemList'])}|{XUR}
if vn(VD.get(XUR,{}))!='Xûr':raise SystemExit('Xûr is missing from the game data')
sells|={up[k] for k in sells if k in up}
VN={k:[vn(VD[k]),px((VD[k]['displayProperties'].get('smallTransparentIcon') or VD[k]['displayProperties'].get('icon')) if k not in up else None),*([up[k]] if k in up else [])] for k in sells}
CUR={str(c['itemHash']):I[str(c['itemHash'])]['displayProperties']['name'] for k in sells for x in VD[k]['itemList'] for c in x.get('currencies')or[] if str(c['itemHash']) in I}
wr('today.json',json.dumps({'v':VN,'c':CUR,'a':{k:v['displayProperties']['name'] for k,v in DEF('Activity').items() if v['displayProperties'].get('name')}},separators=(',',':')))
# a few exotics are sold as a stand-in item with the same name
real={(NM[k],I[k].get('classType')):k for k in IT if IT[k]&8 and k in A}
LOOK={k:real[n] for k,v in I.items() if k not in IT and v.get('itemType') in(0,2) and (v.get('inventory')or{}).get('tierType')==6 and (n:=(v['displayProperties'].get('name'),v.get('classType'))) in real}
# the best mod for each gun, and which mods each gun takes
sp=importlib.util.spec_from_file_location('gun_mods',os.path.join(here,'tools','gun_mods.py'));gm=importlib.util.module_from_spec(sp);sp.loader.exec_module(gm)
GM,GH=gm.make(I,DEF,J,px);wr('gunmods.json',json.dumps(GM,ensure_ascii=False,separators=(',',':')))
# the Weekly page: what can be done each week, with a small picture for the raids, dungeons and missions
sp=importlib.util.spec_from_file_location('weekly',os.path.join(here,'tools','weekly.py'));wm=importlib.util.module_from_spec(sp);sp.loader.exec_module(wm)
os.makedirs(os.path.join(out,'wk'))
def shot(k,u):
    im=Image.open(io.BytesIO(keep(BN+u))).convert('RGB');w,h1=im.size;h2=min(h1,w*9//16);im.crop((0,(h1-h2)//2,w,(h1+h2)//2)).resize((224,126),Image.LANCZOS).save(os.path.join(out,'wk',k+'.webp'),quality=80,method=6);return k
WKL=wm.make(I,DEF,J,px,here,shot);wr('weekly.json',json.dumps(WKL,ensure_ascii=False,separators=(',',':')))
# where every set drops, boss by boss, for the search on the Armour page
sp=importlib.util.spec_from_file_location('find',os.path.join(here,'tools','find.py'));fm=importlib.util.module_from_spec(sp);sp.loader.exec_module(fm)
wr('find.json',json.dumps(fm.make(I,DEF,here,J('sets'),J('legacy'),WKL),ensure_ascii=False,separators=(',',':')))
print('weekly',len(WKL['k']),'kinds of activity,',len(WKL['b']),'bounties,',len(WKL['hub']),'challenges')
COLS=20;sheet=Image.new('RGBA',(COLS*64,-(-len(pix)//COLS)*64))
with ThreadPoolExecutor(12) as ex:
    for i,b in enumerate(ex.map(lambda u:keep(BN+u),pix)):sheet.paste(Image.open(io.BytesIO(b)).convert('RGBA').resize((64,64),Image.LANCZOS),(i%COLS*64,i//COLS*64))
sheet.save(os.path.join(out,'pc-pix.webp'),quality=82,method=6)
print('artifacts',len(ART),'artifact perks',len(AP),'pictures',len(pix))
# pieces the library has no picture of: the app shows Bungie's own, from its website
IM={k:I[k]['displayProperties']['icon'].rsplit('/',1)[1] for k in IT if k not in W and k not in A and re.fullmatch(r'/common/destiny2_content/icons/[\w.-]+',I[k]['displayProperties'].get('icon')or'')}
wr('hashes.json',json.dumps({'im':IM,'w':W,'a':A,'p':P,'i':IT,'n':NM,'sub':SUBS,'plug':PL,'cap':CAP,'empty':EMPTY,'more':MO,'tune':TU,'art':ART,'ap':AP,'ae':AE,'lo':LO,'look':LOOK,**GH,'xur':[k for k in VN if k==XUR or up.get(k)==XUR]},separators=(',',':')))
print('weapon numbers',len(W),'armour numbers',len(A),'perk numbers',len(P))
