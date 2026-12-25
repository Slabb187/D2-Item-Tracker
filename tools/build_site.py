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
js=patch(js,'farm,activity}[h]||weapons)()','farm,activity,signin:()=>PC.page()}[h]||weapons)()')
js=patch(js,'gear|about|editor|activity)$/.test(h);p.innerHTML','gear|about|editor|activity|signin)$/.test(h);p.innerHTML')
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
names={low(p['n']) for p in J('perks')};P={}
for k,v in I.items():
    n=v.get('displayProperties',{}).get('name','');t=v.get('itemType')
    if t==3 and k not in W and low(strip(n)) in byn:W[k]=str(byn[low(strip(n))]['h'])
    elif t==2 and k not in A and v.get('classType') in(0,1,2):
        x=an.get((low(n),CLS[v['classType']]))
        if x:A[k]=x
    elif v.get('plug') and low(n) in names:P[k]=low(n)
ALL={k:[3,2].index(v['itemType']) for k,v in I.items() if v.get('itemType') in(2,3)}
wr('hashes.json',json.dumps({'w':W,'a':A,'p':P,'t':ALL},separators=(',',':')))
print('weapon numbers',len(W),'armour numbers',len(A),'perk numbers',len(P))
