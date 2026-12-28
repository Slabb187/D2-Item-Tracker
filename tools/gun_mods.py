# The best mod for each gun's mod slot, worked out per gun and purpose. build_site.py calls make().
# The order of preference comes from comparing the sources in gun_mods.json. The magazine and heat numbers come from the game's own
# stat tables, for the roll the library recommends.
import json,re
MAG,AMMO,HEAT=3871231066,925767036,3481294762
SAME={'Mag':'Backup Mag','Targeting':'Targeting Adjuster','Counterbalance':'Counterbalance Stock'} # short names Adept mods use
WHAT={
'Backup Mag':'A bigger magazine: 30 more on the stat, or 40 for the enhanced and Adept versions.',
'Quick Access Sling':'You draw this gun and put it away about 10% faster.',
'Targeting Adjuster':'More target acquisition, so shots stick to targets a little better: 5, or 7 enhanced.',
'Counterbalance Stock':'Recoil goes straighter up: 15 recoil direction, or 35 enhanced.',
'Freehand Grip':'Hip fire is about 30% tighter.',
'Icarus Grip':'15 airborne effectiveness, so jumping costs less accuracy.',
'Sprint Grip':'The gun is ready faster and steadier just after you sprint.',
'Radar Tuner':'The radar comes back as soon as you stop aiming.',
'Radar Booster':'The radar sees a little further.',
'Full Auto Retrofit':'Keeps firing while you hold the trigger.',
'Ballistics':'6 range and 6 stability, or 7 of each enhanced.',
'Tactical':'6 reload speed and 6 handling, or 7 of each enhanced.',
'Aerodynamics':'6 blast radius and 6 projectile speed, or 7 of each enhanced.',
'Tension':'6 draw time and 6 accuracy, or 7 of each enhanced.',
'Flight':'6 projectile speed, persistence and range, or 7 of each enhanced.',
'Edge':'6 charge rate and 6 guard, or 7 of each enhanced.',
'Anti-Flinch':'About 15% less flinch when you’re shot.',
'Bandolier':'A little more ammo generation and a slightly bigger magazine.',
'Abundant Ammo':'10 ammo generation, or 12 enhanced, so kills with it fill your Special and Heavy ammo sooner.',
'Synergy':'About every 12 kills (6 in PvP) drop an elemental pickup of the gun’s element, or an Orb of Power from a Kinetic gun.',
'Stunloader':'Stunning a Champion refills half the magazine.',
'Range':'10 range.','Stability':'10 stability.','Handling':'10 handling.','Reload':'10 reload speed.','Impact':'10 impact, for slightly harder hits.',
'Charge Time':'Charges a little faster.','Draw Time':'10 draw time, so you shoot faster.','Accuracy':'10 accuracy.','Blast Radius':'10 blast radius.',
'Projectile Speed':'10 projectile speed.','Persistence':'10 persistence, so shots last longer.','Shield Duration':'10 shield duration.',
'Vent Speed':'10 vent speed.','Heat Generated':'Each shot makes less heat, so you get more shots before it overheats.'}

def make(I,DEF,J,px):
    PS,SG=DEF('PlugSet'),DEF('StatGroup');T=json.load(open(__file__.replace('.py','.json'),encoding='utf-8'));W,PK=J('weapons'),J('perks')
    dp=lambda h:I[str(h)]['displayProperties'];cat=lambda h:((I.get(str(h))or{}).get('plug')or{}).get('plugCategoryIdentifier','')
    # every weapon mod: which kind it is, and whether it's the plain, enhanced or Adept version
    fam,plug,empty={},{},set()
    def kind(h):
        c,n=cat(h),dp(h).get('name','')
        if c.endswith('weapon.mod_empty'):return empty.add(str(h)) if n=='Empty Mod Socket' else None
        if not re.fullmatch(r'v\d+\.weapon\.mod_(guns|damage|magazine|sword|mag_adjusting)',c) or not n:return None
        ver=2 if n.startswith('Adept ') else 1 if n.startswith('Enhanced ') or I[str(h)].get('itemTypeDisplayName','').startswith('Enhanced') else 0
        n=re.sub('^(Adept|Enhanced) ','',n);n=SAME.get(n,n)
        if n not in fam:fam[n]=[n,WHAT.get(n,''),px(dp(h).get('icon'))]
        plug[str(h)]=[list(fam).index(n),ver];return n
    sets,where={},{}
    for k,v in I.items():
        if v.get('itemType')!=3:continue
        for s in (v.get('sockets')or{}).get('socketEntries',[]):
            p=str(s.get('reusablePlugSetHash')or'')
            if p in PS and p not in sets:
                l=[str(x['plugItemHash']) for x in PS[p]['reusablePlugItems'] if str(x['plugItemHash']) in I]
                sets[p]=[h for h in l if kind(h)] if any(cat(h).endswith('weapon.mod_empty') for h in l) and not any('masterworks' in cat(h) for h in l) else []
            if sets.get(p):where[k]=p;break
    order=sorted(set(where.values()));names=list(fam)
    rules=lambda h:' '.join(r.get('failureMessage','') for r in I[h]['plug'].get('insertionRules')or[])
    def needs(p): # 0 any copy, 1 shaped or enhanced guns, 2 Tier 3 and up, 3 Adept copies
        out={}
        for h in sets[p]:
            k,v=plug[h];n=v+1 if v else int('Shaped' in rules(h))
            out[names[k]]=min(out.get(names[k],9),n)
        return out
    need={p:needs(p) for p in order}
    inv=lambda h,st:sum(s['value'] for s in (I.get(str(h))or{}).get('investmentStats',[]) if s['statTypeHash']==st)
    def shown(h,st): # the game's own table from stat points to what you see
        g=next((s for s in SG[str(I[h]['stats']['statGroupHash'])]['scaledStats'] if s['statHash']==st),None)
        if not g:return None
        t=g['displayInterpolation']
        def f(x):
            x=max(0,min(g['maximumValue'],x))
            if x<=t[0]['value']:return round(t[0]['weight'])
            for a,b in zip(t,t[1:]):
                if x<=b['value']:return round(a['weight']+(x-a['value'])/(b['value']-a['value'])*(b['weight']-a['weight']))
            return round(t[-1]['weight'])
        return f
    recs,ix,out,stat=[],{},{},{'none':0,'only enhanced':0}
    for w in W:
        h=str(w['h']);p=where.get(h)
        if not p or w.get('x') or I[h]['inventory'].get('tierType')==6:continue
        N,t,prim=need[p],w['t'],w['a']=='Primary';rows=[]
        breech=t=='Grenade Launcher' and 'Backup Mag' not in N;heat='Heat Generated' in N
        best=next((v+1 for v in(1,2) if any(plug[h]==[names.index('Backup Mag'),v] for h in sets[p])),0) if 'Backup Mag' in N else 0
        c=T['cur'].get(re.sub(r' \((Adept|Timelost|Harrowed)\)$','',w['n'])+'|'+t,{})
        for q in range(4):
            idx=(w.get('R')or[[0,[]]]*4)[q][1];L=[]
            add=lambda m,why:m in N and not any(x[0]==m for x in L) and L.append([m,why])
            sword=t=='Sword';st=AMMO if sword else MAG;f=shown(h,st);gain=''
            if 'Backup Mag' in N and f:
                b=inv(h,st)+sum(inv(PK[i]['h'],st) for i in idx);x,y,z=f(b),f(b+30),f(b+40)
                one=lambda n:f'{n} ammo becomes' if sword else '1 shot becomes' if n==1 else f'{n} shots become'
                gain=f'{one(x)} {y}'+(f', or {z} enhanced.' if z>y else '.') if y>x else f'{one(x)} {z}, but only with the {"enhanced" if best==2 else "Adept"} version.' if z>x else ''
                full=not gain;stat['none']+=full;stat['only enhanced']+=z>x and y==x
            if best!=2:gain=gain.replace(' enhanced.',' with the Adept version.')
            star='but only' in gain # nothing from the plain version, so only a copy that takes a better one should get it
            mag=lambda:add('Backup Mag',gain) if gain and (not star or best) else None
            late=lambda:add('Backup Mag',gain or 'Only if your copy has a smaller magazine perk. The recommended roll is already at the most this gun can hold.') if 'Backup Mag' in N else None
            sling=lambda:add('Quick Access Sling','Faster to swap to and away from, which is most of what you do with a gun like this.')
            pick='It drops '+{'Solar':'Firesprites','Arc':'Ionic Traces','Void':'Void Breaches','Stasis':'Stasis Shards','Strand':'Tangles'}.get(w['e'],'Orbs of Power')+' as you clear enemies.'
            if q<3:
                if heat:
                    g=shown(h,HEAT);b=inv(h,HEAT)+sum(inv(PK[i]['h'],HEAT) for i in idx);x,y=g(b),g(b+10)
                    if y<x:add('Heat Generated',f'About {round((x/y-1)*100)}% more shots before it overheats.')
                    add('Tactical','Faster venting and handling. It fits any copy.')
                    add('Vent Speed','Gets you shooting again sooner after it overheats.')
                elif t=='Rocket Launcher' or breech:
                    sling();add('Tactical','Faster reloads and swaps.')
                    add('Aerodynamics','A slightly bigger, faster blast.') if q<2 else None
                elif t=='Combat Bow':
                    if q==2:add('Draw Time','More arrows during a damage phase.')
                    add('Quick Access Sling','The curators’ pick for bows, because you swap to another gun between arrows.');add('Targeting Adjuster','The one most people use on bows, for easier precision hits.')
                else:
                    mag()
                    if sword and q==2:add('Impact','Better than extra ammo if the damage phase ends before you run out.')
                    if t in('Fusion Rifle','Linear Fusion Rifle') and q==2:add('Charge Time','Slightly more damage per second if ammo isn’t the limit.')
                    if (not L or star) and not prim:sling();late()
                    if t=='Linear Fusion Rifle' and q==2:add('Quick Access Sling','For swapping between two guns during a damage phase.')
                    if q==1 and prim:add('Synergy',pick)
                    if prim:add('Abundant Ammo','Its kills fill your Special and Heavy ammo sooner.')
                    if q!=1:add('Stunloader','For activities where you stun Champions with this gun.')
                    late()
                if q==1:add('Synergy',pick)
            else:
                rec=(w['st'].get('Recoil')or 0)+sum((PK[i].get('s')or{}).get('Recoil',0) for i in idx)
                kick=lambda:add('Counterbalance Stock',f'This gun kicks sideways (recoil direction {rec} of 100), and this straightens it.')
                ta=lambda why='More forgiving aim.':add('Targeting Adjuster',why);bal=lambda:add('Ballistics','More range and stability together.')
                if t=='Hand Cannon':ta('More forgiving headshots. The curators’ usual pick for hand cannons.');bal();add('Icarus Grip','If you fight in the air.')
                elif t in('Auto Rifle','Pulse Rifle','Scout Rifle','Submachine Gun','Sidearm'):
                    if rec<70:kick()
                    bal();add('Aerodynamics','A slightly bigger, faster blast.')
                    if rec<80:kick()
                    ta();add('Range','For winning longer fights.')
                elif t=='Shotgun':add('Range','Range decides most shotgun fights.');bal();sling();ta('Helps slugs find the head.') if 'Slug' in w['f'] else None
                elif t=='Sniper Rifle':ta('More forgiving headshots.');sling();add('Handling','Quicker to aim and swap.')
                elif t=='Fusion Rifle':add('Range','Tighter bolts at a distance.');ta('Helps more bolts land.');add('Charge Time','Fires sooner after you pull the trigger.')
                elif t=='Glaive':add('Freehand Grip','Glaives are fired from the hip, and this tightens that.');sling()
                elif t=='Rocket Launcher' or breech:sling();add('Aerodynamics','A slightly bigger, faster blast.')
                elif t=='Sword':add('Impact','Harder swings.');mag();late()
                elif t in('Machine Gun','Grenade Launcher'):mag();ta() if t=='Machine Gun' else sling();late()
                else:ta('More forgiving headshots.' if t!='Trace Rifle' else 'Helps the beam stay on target.');add('Draw Time','You shoot faster.');bal();add('Charge Time','Fires sooner.')
            mine=c.get(('pve','pve','boss','pvp')[q])or(c.get('pve') if q==2 else None)or[];note=[]
            for m in mine:
                if m==L[0][0]:note=['Voltron curators pick it for this gun too.']
                elif m in N and not any(x[0]==m for x in L):L.append([m,'A Voltron curator’s pick for this gun.'])
            nd=lambda x:best if x[0]=='Backup Mag' and star else N[x[0]]
            L=L[:4] if any(nd(x)==0 for x in L[:4]) else L[:3]+[next(x for x in L[3:] if nd(x)==0)] if any(nd(x)==0 for x in L[3:]) else L[:3]
            if not any(nd(x)==0 for x in L):
                m=next((m for m in(['Backup Mag'] if gain and not star else [])+['Quick Access Sling','Targeting Adjuster'] if N.get(m)==0),None)
                if m:L.append([m,gain if m=='Backup Mag' else WHAT[m]])
            if not any(nd(x)==0 for x in L):raise SystemExit(f"No mod fits a plain {w['n']}")
            row=[[names.index(m),nd([m]),' '.join([y,*(note if not k else [])]).strip()] for k,(m,y) in enumerate(L)]
            key=json.dumps(row);ix.setdefault(key,len(recs));recs.append(row) if ix[key]==len(recs) else None;rows.append(ix[key])
        u='Heat' if heat else 'Breech Grenade Launcher' if breech else t
        out[h]=[*rows,u,order.index(p)]
    bad=[m for m in names if not WHAT.get(m) and not re.search('Optics',m) and any(m in need[p] for p in order)]
    if bad:print('WARNING: weapon mods with no description:',', '.join(bad))
    for m,n in{'CQC Optics: Low':'Less zoom.','CQC Optics: High':'More zoom.','Marksman Optics: Low':'Less zoom.','Marksman Optics: High':'More zoom.'}.items():
        if m in fam:fam[m][1]=n
    if len(out)<1000 or not empty:raise SystemExit('Weapon mods are missing from the game data')
    print('weapon mods',len(fam),'guns with a best mod',len(out),'kinds of advice',len(recs),'magazine already full',stat)
    use={k:[[n,u,[[names.index(m),p] for m,p in d.items() if m in names]] for n,u,d in v] for k,v in T['use'].items()}
    return {'f':list(fam.values()),'s':[sorted({plug[h][0] for h in sets[p] if WHAT.get(names[plug[h][0]]) or 'Optics' in names[plug[h][0]]}) for p in order],'r':recs,'w':out,'use':use,'src':T['src'],'read':T['read']},{'gh':plug,'ge':sorted(empty),'gl':[sets[p] for p in order],'gs':{k:order.index(p) for k,p in where.items() if I[k]['inventory'].get('tierType')!=6}}
