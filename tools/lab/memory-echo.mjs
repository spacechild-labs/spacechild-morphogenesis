// Follow-up to tools/lab/memory-horizon.mjs, written AFTER its result was seen: exploratory, not a planned measure.
// Does the motion of a port after its own last feed depend on anything but that feed? Same development seeds.
// docs/MEMORY-HORIZON.md, "Follow-up".   node tools/lab/memory-echo.mjs
const R = new URL('../../src/', import.meta.url).href;
const { makeManifest, runManifest } = await import(R+'kernel/manifest2.js'); const { E3_LAW, E3_LAW_ID } = await import(R+'kernel/e3/law.js');
const { stimulusEvents } = await import(R+'kernel/e3/stimulus.js'); const { E3_GROWTH_DIGEST } = await import(R+'kernel/protocols/e3-growth-v0.1.js');
// one port's component: a refinement text rooted at the port (tree or not; enough to tell trajectories apart)
function comp(st, port){ const adj=st.types.map(()=>[]); for(const [a,b,t] of st.bonds){adj[a-1].push([b-1,t]);adj[b-1].push([a-1,t]);}
 const seen=new Map([[port-1,0]]); const q=[port-1]; for(const x of q) for(const [y] of adj[x]) if(!seen.has(y)){seen.set(y,seen.get(x)+1);q.push(y);}
 let c=new Map(q.map(x=>[x,seen.get(x)+':'+st.types[x]+':'+st.res[x]])); for(let r=0;r<6;r++) c=new Map(q.map(x=>[x,c.get(x)+'('+adj[x].map(([y,t])=>t+c.get(y)).sort().join()+')'].map((v,i)=>i&&v.length>200?hash(v):v))); return q.map(x=>c.get(x)).sort().join('|'); }
function hash(s){let h=5381n;for(let i=0;i<s.length;i++)h=(h*33n^BigInt(s.charCodeAt(i)))&0xffffffffffffffffn;return h.toString(36);}
for (const rs of ['branch-v1','branch-v1-shuffle-2','branch-v1-shuffle-4','branch-v1-shuffle-5']) {
 const byGap=new Map(); const delay={}; let bad=0;
 for(let i=0;i<100;i++){ const base=stimulusEvents('focus-4',(0xdd00a000+i).toString(16));
  for(const rev of [0,1]){ const ev=rev?base.events.map(e=>({...e,tick:11-e.tick})).sort((x,y)=>x.tick-y.tick||x.site-y.site):base.events; const inputs={schema:base.schema,events:ev};
   const m=makeManifest({modelId:'e3-check',lawId:E3_LAW_ID,seed:(0xdd00b000+i).toString(16),maxTicks:40,parameters:{ruleSet:rs},protocolDigest:E3_GROWTH_DIGEST},inputs); const tr=runManifest(m,inputs).trace.map(r=>E3_LAW.parseState(r.state));
   for(let p=1;p<=4;p++){ const [f,l]=ev.filter(e=>e.site===p).map(e=>e.tick); const traj=[]; for(let k=0;k<=12;k++) traj.push(comp(tr[l+1+k],p)); let last=0; for(let k=1;k<=12;k++) if(traj[k]!==traj[k-1]) last=k; delay[last]=(delay[last]||0)+1;
    const g=l-f; if(!byGap.has(g)) byGap.set(g,new Set()); byGap.get(g).add(traj.map(hash).join()); } } }
 const uniq=g=>[...byGap.get(g)]; const gaps=[...byGap.keys()].sort((a,b)=>a-b); const cls=new Map(); for(const g of gaps) for(const u of uniq(g)){ if(!cls.has(u)) cls.set(u,[]); cls.get(u).push(g);} 
 console.log(rs,'\n  port settles k frames after ITS last feed:',JSON.stringify(delay),'\n  trajectories per gap:',gaps.map(g=>g+':'+byGap.get(g).size).join(' '),'\n  gaps sharing one post-feed trajectory:',[...cls.values()].map(v=>v.join(',')).slice(0,14).join(' / '));
 const lateK=3; const late=new Map(); for(const g of gaps) for(const u of uniq(g)){const t=u.split(',').slice(lateK).join(); if(!late.has(t)) late.set(t,new Set()); late.get(t).add(g);} console.log('  distinct from k=3 on:',late.size,[...late.values()].map(s=>[...s].join(',')).slice(0,8).join(' / '));
}
