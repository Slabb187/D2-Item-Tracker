"""Where each armour piece comes from, for the search on the Armour page. The boss tables are typed in tools/find.json; what vendors offer comes from the game data."""
import json,os,re
def make(I,DEF,here,sets,legacy,weekly):
    T=json.load(open(os.path.join(here,'tools','find.json'),encoding='utf-8'));V=DEF('Vendor');by={s['n']:s for s in sets};used=set();out={}
    for n,x in T['sets'].items():
        if n not in by:raise SystemExit(f'find.json: there is no set called {n}')
        if x.get('k') and x['k'] not in weekly['k']:raise SystemExit(f"find.json: unknown activity {x['k']}")
        if x.get('e'):
            got=set(''.join('01234' if s=='*' else s for _,s in x['e']))
            if got!=set('01234') and not x.get('note'):raise SystemExit(f'find.json: {n} has a slot that drops nowhere')
        used|=set(x['s']);out[n]={k:v for k,v in x.items() if k!='s' or v}
    for s in sets:
        if re.search(r'raid|dungeon',s['src'],re.I) and not out.get(s['n'],{}).get('k'):print('WARNING: no boss table for',s['n'],'from',s['src'])
    name={p['h']:(s['n'],p['s']) for s in sets for p in s['p']}
    for h,(who,at) in T['vendors'].items():
        for i in V[h].get('itemList',[]):
            p=name.get(str(i['itemHash']))
            if not p:continue
            cost=[(c['quantity'],I[str(c['itemHash'])]['displayProperties']['name']) for c in i.get('currencies',[])]
            rank=next((m[1] for f in i.get('failureIndexes',[]) if (m:=re.match(r'Requires Rank (\d+)$',V[h]['failureStrings'][f]))),None)
            v=out.setdefault(p[0],{}).setdefault('v',{}).setdefault(h,{'n':who,'at':at,'c':'','r':{}})
            if cost:v['c']=f'{cost[0][0]:,} {cost[0][1]}' if h!='3751514131' else 'Strange Coins'
            if rank:v['r'][str(p[1])]=int(rank)
    for x in out.values():
        if 'v' in x:x['v']=[[v['n'],v['at'],v['c'],[v['r'].get(str(k),0) for k in range(5)] if v['r'] else 0] for v in x['v'].values()]
    old={}
    for t in sorted({x[3] for x in legacy}):
        m=next((s for r,s in T['old'] if re.search(r,t)),None)
        if m:old[t]=m
    if set(T['guides'])-used:raise SystemExit(f"find.json: unused guides {set(T['guides'])-used}")
    return{'s':out,'g':T['guides'],'best':T['best'],'old':old,'rot':{k:weekly['rot'][k] for k in('raid','dungeon')},'k':{x['k']:weekly['k'][x['k']]['n'] for x in out.values() if x.get('k')},'checked':T['checked']}
