# The Weekly page's list: every activity, challenge, bounty and reward that starts again on Tuesdays, taken from the game's own
# data. app/week.js reads it and fills in what the player has done. build_site.py calls make().
# Raid encounters, how their challenges work and the order raids and dungeons take turns come from weekly.json, which is typed in.
import json,os,re
RAID,DUNGEON,NIGHTFALL,EMPIRE,NIGHTMARE,STORY,ARENA='Raid','Dungeon','Nightfall','Empire Hunt','Nightmare Hunt','Story','Seasonal Arena'
HUB,IRON='1809960056','3319172235' # the season's challenges, and Iron Banner's
LEVELS=['Explorer','Normal','Standard','Advanced','Expert','Legend','Master','Grandmaster','Contest','Brave','Legendary','Fabled','Mythic','Ultimatum','Eternity']
PLAY={'Fireteam Ops':'fireteam','Arena Ops':'arena','Crucible Ops':'crucible'}
STEPS={907263283:('fireteam',1),1441439085:('fireteam',2),1401467995:('fireteam',3),2673092981:('arena',1),1621749561:('arena',2),2163288025:('arena',3),4246048527:('crucible',1),444837989:('crucible',2),4153063623:('crucible',3)}
ALERT,EPIC,FIRE=3511848321,372927999,{2546093814:'Brave',2132781356:'Legendary'}
KEPLER={1235951078:'Quarantine',455454010:'Gouge',3506589808:'The Message',222766567:'Commencement',769745689:'Charge',3420537592:'The Invitation'}
def make(I,DEF,J,px,here,shot=None):
    typed=json.load(open(os.path.join(here,'tools','weekly.json'),encoding='utf-8'))
    A,AT,DS,OB,MS,RC,PN,VD,PR,EC=(DEF(n) for n in('Activity','ActivityType','Destination','Objective','Milestone','Record','PresentationNode','Vendor','Progression','EventCard'))
    nm=lambda v:((v or{}).get('displayProperties')or{}).get('name','')or'';ds=lambda v:((v or{}).get('displayProperties')or{}).get('description','')or''
    # the game writes [Solar] Solar for an icon and its word, and {var:...} for numbers only it knows
    clean=lambda t:re.sub(r'\s+',' ',re.sub(r'\{var:\d+\}','',re.sub(r'\[([^\]]+)\] ?(?=\1)','',re.sub(r'[\ue000-\uf8ff]','',t)))).strip()
    word=lambda t:re.sub(r'\[([^\]]+)\]',r'\1',clean(t)).strip()
    out={'a':{},'k':{},'o':{},'rot':{},'checked':typed['checked']};warn=lambda *a:print('WARNING: weekly:',*a)
    def key(k,n,t,**x):
        out['k'].setdefault(k,{'n':n,'t':t,**{a:b for a,b in x.items() if b not in(None,'',[])}});return k
    slug=lambda n:re.sub(r'[^a-z]','',n.lower().replace('the ',''))
    places={a['n'].lower():a for a in J('activities')};place=lambda n:next((places[x]['n'] for x in(n.lower(),re.sub(r'^the ','',n.lower()),n.lower().replace(' (epic)',', epic version')) if x in places),None)
    pic=lambda v:px(((v or{}).get('displayProperties')or{}).get('icon')) if ((v or{}).get('displayProperties')or{}).get('hasIcon') else None
    ordr={RAID:[],DUNGEON:[]};obj={}
    pics={}
    for h,a in A.items():
        n,t,d=nm(a),nm(AT.get(str(a.get('activityTypeHash')))),nm(DS.get(str(a.get('destinationHash'))));mode=a.get('activityModeTypes')or[];ch=[c['objectiveHash'] for c in a.get('challenges')or[]]
        if not n:continue
        bits=n.split(': ');lv=next((re.sub(r' \(.*','',b) for b in reversed(bits[1:]) if re.sub(r' \(.*','',b) in LEVELS),'');k=None
        if re.match(r'(Featured (Encore|Reprise)|Pantheon|The Pantheon)\b',n):
            k=key('pantheon','Pantheon','pantheon',l=place('Pantheon'));b2=re.sub(r'^(Featured (Encore|Reprise)|The Pantheon|Pantheon): |: Customize$','',n);out['a'][h]=[k,'',('Featured: ' if n.startswith('Featured') else '')+(b2.split(': ')[0] if n.startswith('Featured') else b2)]
        elif t in(RAID,DUNGEON) or 4 in mode or 82 in mode:
            b=re.sub(r': .*','',n);kind=RAID if t==RAID or 4 in mode else DUNGEON
            if ch or slug(b) in(out['k'] and [x.split(':')[1] for x in out['k'] if ':' in x]) or b in typed['raids'] or b in typed['rot']['dungeon']['l'] or b=='Equilibrium':
                k=key(f'{kind.lower()}:{slug(b)}',re.sub(r'^The (?=Shattered)','',b),kind.lower(),l=place(b));out['k'][k].setdefault('q',b)
                for c in ch:
                    o=OB.get(str(c),{});obj.setdefault(c,[k,0,o.get('completionValue',1)])
        elif t==NIGHTFALL and lv in('Advanced','Expert','Master','Grandmaster','Adept') and bits[0].startswith('Nightfall'):
            k=key('nightfall','Nightfall','place');out['a'][h]=[k,lv,word(ds(a))[:60] if len(bits)<3 and len(ds(a))<60 else bits[-1]];continue
        elif t==EMPIRE:k=key('empire','Empire Hunt','place');out['a'][h]=[k,lv,re.sub(r'^Empire Hunt: ','',bits[0] if bits[0]!='Empire Hunt' else bits[1])];continue
        elif t==NIGHTMARE:k=key('nightmare','Nightmare Hunts','place');out['a'][h]=[k,lv,bits[1] if len(bits)>1 else ''];continue
        elif t==ARENA and n.startswith('Dares of Eternity'):k=key('dares','Dares of Eternity','place')
        elif t==STORY and n.startswith('Simulation: '):k=key('exo','Exo challenge','place');out['a'][h]=[k,'',bits[1]];continue
        elif t==STORY and lv in('Advanced','Expert','Master') and d in("Savathûn's Throne World",'Neomuna'):k=key('throne' if 'Throne' in d else 'neomuna','Throne World mission' if 'Throne' in d else 'Neomuna mission','place');out['a'][h]=[k,lv,bits[0]];continue
        elif 84 in mode:k=key('trials','Trials of Osiris','event')
        elif 19 in mode:k=key('iron','Iron Banner','event')
        elif n.startswith('The Blind Well'):k=key('well','The Blind Well','place')
        for c in ch:
            if c in STEPS:p,s=STEPS[c];obj[c]=[key('play:'+p,next(x for x,y in PLAY.items() if y==p),'portal'),s,OB[str(c)]['completionValue']];k=k or 'play:'+p
            elif c==ALERT:obj[c]=[key('alert','Grandmaster Alert','portal'),0,1];k='alert';out['a'][h]=[k,'Grandmaster',re.sub(r': (Customize|Matchmade|Grandmaster)$','',n)];break
            elif c in KEPLER:obj[c]=[key('kepler:'+slug(KEPLER[c]),KEPLER[c],'kepler'),0,1];k=obj[c][0]
            elif c in FIRE:obj[c]=[key('fire','Fire and Ice','fire'),0,1];k='fire'
        else:
            if not k and d in PLAY:k='play:'+PLAY[d]
        if k and a.get('pgcrImage') and 'missing' not in a['pgcrImage'] and 'placeholder' not in a['pgcrImage']:pics.setdefault(k,{}).setdefault(a['pgcrImage'],0);pics[k][a['pgcrImage']]+=1
        if k and h not in out['a']:out['a'][h]=[k,lv or next((x for x in LEVELS if re.match(x+r'\b',n)),'')]
    for c in(*STEPS,ALERT,EPIC,*KEPLER,*FIRE):
        if c not in obj:warn('no activity has the weekly challenge',c,nm(OB.get(str(c),{})))
    if EPIC in obj:
        obj[EPIC][0]='raid:'+slug('The Desert Perpetual (Epic)')
        base=next((c for c,v in obj.items() if v[0]=='raid:'+slug('The Desert Perpetual') ),None)
    out['o']={str(c):v+[word(OB.get(str(c),{}).get('progressDescription')or'')] for c,v in obj.items() if v[0] in out['k']}
    out['k']={k:v for k,v in out['k'].items()}
    # raids: their encounters, and the milestone Bungie reports them under
    for b,r in typed['raids'].items():
        k='raid:'+slug(b)
        if k not in out['k']:warn('no raid called',b);continue
        out['k'][k].update({'e':r['e']} if r['e'] else {},**({'d':r['d']} if r.get('d') else {}))
    for h,m in MS.items():
        for a in m.get('activities')or[]:
            k=(out['a'].get(str(a['activityHash']))or[''])[0]
            if k:out['k'][k].setdefault('m',h);break
    for t in('raid','dungeon'):
        r=typed['rot'][t];l=[f'{t}:{slug(n)}' for n in r['l']]
        for n,k in zip(r['l'],l):
            if k not in out['k']:raise SystemExit(f'Weekly: {n} is missing from the game data')
        out['rot'][t]={'at':r['at'],'i':r['i'],'l':l}
    out['rot']['curse']=typed['rot']['curse'];out['about']=typed['about']
    # challenges: the season's weekly and daily ones, and Iron Banner's
    item=lambda q:[nm(I.get(str(q['itemHash']))),q.get('quantity',1)]
    def under(h,seen):
        n=PN.get(str(h))
        if not n or h in seen:return[]
        seen.add(h);return[c['recordHash'] for c in n['children'].get('records')or[]]+[x for c in n['children'].get('presentationNodes')or[] for x in under(c['presentationNodeHash'],seen)]
    def recs(card):
        l=[]
        for h in under(EC[card]['triumphsPresentationNodeHash'],set()):
            r=RC.get(str(h));o=[OB.get(str(x),{}) for x in(r or{}).get('objectiveHashes')or[]]
            if r and nm(r) and o:l.append([str(h),nm(r),word(re.sub(r'\s*\nOR\s*\n',' Or: ',ds(r))),word(o[0].get('progressDescription')or''),o[0].get('completionValue',1),'d' if (r.get('completionInfo')or{}).get('toastStyle')==16 else 'w',[x for x in(item(q) for q in r.get('rewardItems')or[]) if x[0] and not re.match(r'(XP|Event XP|Weekly Rank Progress|Weekly Bonus)',x[0])],r.get('scope',0)])
        return l
    if HUB not in EC or IRON not in EC:raise SystemExit('Weekly: the season’s challenges are missing from the game data')
    out['hub'],out['iron']=recs(HUB),recs(IRON)
    out['track']=[str(EC[HUB]['rewardProgressionHash']),[item(r) for r in PR[str(EC[HUB]['rewardProgressionHash'])].get('rewardItems')or[]]];out['irontrack']=str(EC[IRON]['rewardProgressionHash'])
    # weekly bounties, who has them, and which of a vendor's reasons for not selling mean that it's done
    vs,bt={},{}
    for h,v in VD.items():
        if h not in typed['vendors']:continue
        for x in v['itemList']:
            i=I.get(str(x['itemHash']));lab=((i or{}).get('inventory')or{}).get('stackUniqueLabel')or''
            if i and nm(i) and ('week' in lab.lower() or 'weekly' in(i.get('itemTypeDisplayName')or'').lower()) and 'crimson' not in lab:
                bt[str(x['itemHash'])]=[h,nm(i),'' if ds(i).startswith('"') else word(ds(i)),[[word(OB.get(str(o),{}).get('progressDescription')or''),OB.get(str(o),{}).get('completionValue',1)] for o in(i.get('objectives')or{}).get('objectiveHashes')or[]],[n for n in(nm(I.get(str(r['itemHash']))) for r in(i.get('value')or{}).get('itemValue')or[] if r['itemHash']) if n and not n.startswith('XP')]]
        if any(b[0]==h for b in bt.values()):vs[h]=[nm(v),typed['vendors'][h],px((v['displayProperties'].get('smallTransparentIcon') or v['displayProperties'].get('icon'))),[n for n,s in enumerate(v.get('failureStrings')or[]) if re.search(r'already (been )?complet|once per week|weekly rewards earned',s,re.I)],[n for n,s in enumerate(v.get('failureStrings')or[]) if re.search(r'only one at a time|limit reached|already (acquired|purchased|claimed)',s,re.I)],v.get('failureStrings')or[]]
    out['b'],out['v']=bt,vs
    asc=[b for b,x in bt.items() if x[1]=='Ascendant Challenge']
    if len(bt)<20 or len(asc)<1:raise SystemExit('Weekly: the weekly bounties are missing from the game data')
    # clan engrams: this week's and last week's
    cl=MS.get('4253138191')
    if not cl:raise SystemExit('Weekly: clan engrams are missing from the game data')
    out['clan']={c:[x.get('categoryIdentifier',''),nm(x),{e:[nm(y),word(ds(y))] for e,y in(x.get('rewardEntries')or{}).items()}] for c,x in(cl.get('rewards')or{}).items()}
    # names of what activities say they give
    out['r']={h:nm(v) for h,v in I.items() if v.get('itemType')==20 and re.search(r'^(High-Stat |Deepsight|Raid|Dungeon|Powerful|Pinnacle|Exotic|Nightfall|Weekly|Bonus|Ascendant|Enhancement|Legendary|Iron Banner|Trials|Crucible|Kepler|Destination|Weapon Pattern)[\w-]*',nm(v)) and '{' not in nm(v) and len(nm(v))<44}
    out['r']['3956025454']='Ops Bonus Drop'
    # a small picture for each, cut from the game's own loading screen for it
    for k,v in out['k'].items():
        if k in pics and shot and v['t'] in('raid','dungeon','kepler','fire','pantheon'):v['p']=shot(k.replace(':','-'),max(pics[k],key=pics[k].get))
    left=[k for k in('play:fireteam','play:arena','play:crucible','alert','pantheon','nightfall','empire','nightmare','throne','neomuna','dares','exo','trials','iron','fire') if k not in out['k']]
    if left:warn('nothing found for',', '.join(left))
    if len([k for k in out['k'] if k.startswith('raid:')])<11 or len([k for k in out['k'] if k.startswith('dungeon:')])<11:raise SystemExit('Weekly: raids or dungeons are missing from the game data')
    return out
