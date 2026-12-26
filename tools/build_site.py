# Make the PC copy of the roll library: copies the web app's site folder, patches in the sign-in page,
# bundles the font, and writes hashes.json (every Bungie item number -> the entry in this library).
# usage: python3 -I tools/build_site.py SITE_DIR ITEMS_JSON OUT_DIR
import json,re,sys,os,shutil,hashlib,urllib.request
src,items,out=sys.argv[1:4]
here=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
shutil.rmtree(out,ignore_errors=True);shutil.copytree(src,out)
rd=lambda f:open(os.path.join(out,f),encoding='utf-8').read()
def wr(f,t):open(os.path.join(out,f),'w',encoding='utf-8').write(t)
def patch(t,old,new):
    if t.count(old)!=1:raise SystemExit(f'The web app changed: expected exactly one of {old!r}, found {t.count(old)}')
    return t.replace(old,new)
js=rd('app.js')
js=patch(js,'farm,activity}[h]||weapons)()','farm,activity,signin:()=>PC.page(),characters:()=>PC.chars()}[h]||weapons)()')
js=patch(js,'gear|about|editor|activity)$/.test(h);p.innerHTML','gear|about|editor|activity|signin|characters)$/.test(h);p.innerHTML')
js=patch(js,'data-id="${esc(id)}">Open and track</button>','data-id="${esc(id)}">Open and track</button>${PC.eq(\'s\',id)}')
js=patch(js,'data-i="${D.presets.indexOf(p)}">Use this build</button>','data-i="${D.presets.indexOf(p)}">Use this build</button>${PC.eq(\'p\',D.presets.indexOf(p))}')
js=patch(js,'<button data-act="copyb">Copy as text</button>','${PC.eq(\'e\',0)}<button data-act="copyb">Copy as text</button>')
js=patch(js,'Saved on this device only. Sign in to Claude to sync.','Saved on this PC.')
js=patch(js,"return`<div class=\"pan\"><h3>${n?'Update from DIM'","return PC.panel(n)+`<div class=\"pan\"><h3>${n?'Or update from DIM files'")
js=patch(js,"'Bring in your guns and armour'","'Or bring in DIM files'")
js=patch(js,'This app can’t sign in to Bungie itself. Destiny Item Manager (DIM) can, and it lets you download everything you own as a file that this app reads.','If you’d rather not sign in here, Destiny Item Manager (DIM) lets you download everything you own as files that this app reads.')
js=patch(js,'weapons and is checked for changes every Wednesday morning.','weapons. This PC version holds the data it was built with, and newer data arrives when the app updates itself.')
# app.js keeps everything inside one { } block, so the sign-in code goes at the top of that block
if js.count('\n{\n')+js.startswith('{\n')!=1:raise SystemExit('The web app changed: no single opening block')
i=0 if js.startswith('{\n') else js.index('\n{\n')+1
js=js[:i+2]+open(os.path.join(here,'app','ui','pc.js'),encoding='utf-8').read()+js[i+2:]
wr('app.js',js)
h=rd('index.html')
h=patch(h,'<link rel="stylesheet" href="style.css">','<link rel="stylesheet" href="style.css"><link rel="stylesheet" href="pc.css">')
h=patch(h,'<a id="abt" href="#about">About</a>','<a id="abt" href="#about">About</a><a id="acct" href="#signin">Sign in</a>')
h=re.sub(r'<meta name="claude:search"[^>]*>\n?','',h)
h=patch(h,'<a href="#gear">','<a href="#characters"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3.500-8 8-8s8 3 8 8"/></svg>Characters</a>\n<a href="#gear">')
h=patch(h,'<title>Destiny 2 roll library</title>','<title>D2 Mainframe</title>')
h,n=re.subn(r'<link rel="stylesheet" href="https://fonts[^>]*>','<link rel="stylesheet" href="font.css">',h)
if n!=1:raise SystemExit('font link not found')
wr('index.html',h)
shutil.copy(os.path.join(here,'app','ui','pc.css'),out)
# font, kept in the app so it works offline
get=lambda u:urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'})).read()
css=get('https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@85..115,400..700&display=swap').decode()
for i,u in enumerate(dict.fromkeys(re.findall(r'url\((https[^)]+)\)',css))):
    open(os.path.join(out,f'archivo-{i}.woff2'),'wb').write(get(u));css=css.replace(u,f'archivo-{i}.woff2')
wr('font.css',css)
# item numbers
I=json.load(open(items,encoding='utf-8'));J=lambda f:json.loads(rd(f+'.json'))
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
SUBS,PL,EMPTY={},{},{}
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
    if v.get('itemType')==2:
        for s in (v.get('sockets')or{}).get('socketEntries',[]):
            h=s.get('singleInitialItemHash')
            if cat(h).startswith('enhancements.v2_') and I[str(h)]['displayProperties'].get('name')=='Empty Mod Socket':EMPTY.setdefault(cat(h),{}).setdefault(str(h),0);EMPTY[cat(h)][str(h)]+=1
EMPTY={c:max(x,key=x.get) for c,x in EMPTY.items()}
if len(SUBS)<18 or not {'enhancements.v2_general','enhancements.v2_head'}<=set(EMPTY):raise SystemExit('Subclasses or mods are missing from the game data')
for a in J('abilities'):
    if not any(p[0]==a['n'] and KIND.get(p[1].split('.')[-1])==a['k'] for p in PL.values()):raise SystemExit(f"No game item for {a['n']}")
wr('hashes.json',json.dumps({'w':W,'a':A,'p':P,'i':IT,'n':NM,'sub':SUBS,'plug':PL,'empty':EMPTY},separators=(',',':')))
print('weapon numbers',len(W),'armour numbers',len(A),'perk numbers',len(P))
