// peek-path-v1 (14 Dec 2026): a fifth pre-aim aid, "Peek route" (key peekPath). It draws on the ground how to move
// through the drill: stay hidden from every bot still up, then swing out wide where exactly one angle opens.
//   - green line: the way to the next swing, from where you stand
//   - green ring + arrow: the swing spot, pointing at the angle it opens
//   - amber dot: the corner edge at head height, where to pre-aim before you swing
//   - faint lines and rings: the rest of the route
// How: the kill order planner (hy / Vy in OkAdunfX) already has the walk grid of the map and the order to clear the
// bots in. For each bot in that order, __aimPeekPlan runs a shortest-path search from your position over grid nodes
// that none of the remaining bots can see; a step onto a node that sees only that bot is a swing spot. Each one is
// scored by walking time plus how tight the peek is (distance corner->bot over you->corner, so a wide swing that opens
// the angle slowly beats hugging the wall), and the best one becomes the next leg. Bots that cannot be opened alone
// fall back to the planner's own spot. It re-plans from where you are when you leave the line or kill out of order;
// the work is spread over frames (a couple of ms each) and the sight checks are cached per bot for the round.
// The aid is off by default in every drill (Easy too), "All on" includes it, and it counts like the other aids: a run
// with it on is unranked except in Easy drills.
//   node tools/patch-peek-path.cjs        patches both copies of OkAdunfX.js (safe to run twice; needs next-bot-xray-v1)
const fs = require('fs'), path = require('path');
const LABEL = 'peekPath:{label:"Peek route",hint:"Draws how to clear the drill on the ground, worked out from the map, the bots and where you stand: follow the line hidden, swing out at the ring to open one angle at a time, and pre-aim the amber dot. Leave the line and it re-plans from where you are"},';
const HELPER = String.raw`/* peek-path-v1 */const __ppSlice=.1,__ppMaxRatio=15,__ppMaxWalk=30,__ppDetour=2,__ppMaxPops=80000,__ppMaxCands=160,__ppBudget=2.5,__ppLift=.06;
function*__aimPeekPlan(G,sight,eye,start,bots,cache){const n=G.count,legs=[];let work=0;
const vis=bots.map(b=>{let c=cache&&cache.get(b.id);if(!c||c.length!==n){c=new Int8Array(n);cache&&cache.set(b.id,c)}return c});
const eyeAt=v=>({x:G.x[v],y:G.y[v]+eye,z:G.z[v]});
const sees=(j,v)=>{const c=vis[j];if(c[v]===0){work++;const e=eyeAt(v),h=bots[j].head;c[v]=sight(e,h)||sight(e,{x:h.x,y:h.y-.35,z:h.z})?1:2}return c[v]===1};
let cur=start;
for(let k=0;k<bots.length;k++){const bot=bots[k],h=bot.head,other=v=>{for(let j=k+1;j<bots.length;j++)if(sees(j,v))return!0;return!1};
if(sees(k,cur)){legs.push({id:bot.id,head:h,path:[cur],spot:cur,corner:null});continue}
const dist=new Map([[cur,0]]),par=new Map,heap=new dy,cands=new Map;heap.push(0,cur);let limit=__ppMaxWalk,found=!1,pops=0;
for(;heap.size>0;){const u=heap.pop(),du=heap.lastKey;if(du>dist.get(u))continue;if(du>limit||++pops>__ppMaxPops)break;
for(let e=G.edgeStart[u];e<G.edgeStart[u+1];e++){const v=G.edgeTo[e],dv=du+G.edgeCost[e];if(dv>=(dist.get(v)??1/0)||other(v))continue;
if(sees(k,v)){const c=cands.get(v);(!c||dv<c.walk)&&cands.set(v,{v,u,walk:dv});found||(found=!0,limit=Math.min(limit,dv+__ppDetour));continue}
dist.set(v,dv),par.set(v,u),heap.push(dv,v)}work>48&&(work=0,yield)}
let best=null;for(const c of[...cands.values()].sort((a,b)=>a.walk-b.walk).slice(0,__ppMaxCands)){const e=eyeAt(c.u),d=Math.hypot(h.x-e.x,h.y-e.y,h.z-e.z);let lo=0,hi=1;
for(let i=0;i<7;i++){const m=(lo+hi)/2;sight(e,{x:e.x+(h.x-e.x)*m,y:e.y+(h.y-e.y)*m,z:e.z+(h.z-e.z)*m})?lo=m:hi=m}
const a=Math.max(.25,lo*d),s=eyeAt(c.v),b=Math.max(0,Math.hypot(h.x-s.x,h.y-s.y,h.z-s.z)-a);c.cost=c.walk+__ppSlice*Math.min(__ppMaxRatio,b/a);
c.corner={x:e.x+(h.x-e.x)*lo,y:h.y,z:e.z+(h.z-e.z)*lo};(!best||c.cost<best.cost)&&(best=c);++work>48&&(work=0,yield)}
if(!best){const to=bot.from,p=[cur];if(to!=null&&to>=0&&to!==cur){const f=_i(G,[to]);for(let v=cur,i=0;f.next[v]>=0&&i<4096;i++)p.push(v=f.next[v])}
legs.push({id:bot.id,head:h,path:p,spot:p[p.length-1],corner:null,forced:!0}),cur=p[p.length-1],yield;continue}
const p=[best.v];for(let v=best.u;v!==void 0;v=par.get(v))p.push(v);p.reverse();legs.push({id:bot.id,head:h,path:p,spot:best.v,corner:best.corner}),cur=best.v,yield}
return legs}
function __ppSmooth(a){for(let r=0;r<2&&a.length>2;r++){const o=[a[0]];for(let i=0;i<a.length-1;i++){const p=a[i],q=a[i+1];o.push({x:p.x*.75+q.x*.25,y:p.y*.75+q.y*.25,z:p.z*.75+q.z*.25},{x:p.x*.25+q.x*.75,y:p.y*.25+q.y*.75,z:p.z*.25+q.z*.75})}o.push(a[a.length-1]),a=o}return a}
function __aimPeekPath(){const root=new td;root.name="aim-peek-path",root.visible=!1;
const line=(color,width,opacity,order)=>{const m=new fl({color,linewidth:width,worldUnits:!1,transparent:!0,opacity,depthTest:!0,depthWrite:!1,toneMapped:!1}),g=new r0;g.setPositions([0,0,0,0,0,1]);const l=new pl(g,m);return l.renderOrder=order,l.frustumCulled=!1,l.visible=!1,root.add(l),l};
const shade=line(0,7,.3,3),next=line(4906624,4,.95,4),later=line(16777215,2.5,.4,3),lines=[shade,next,later];
const mat=(color,opacity,depthTest)=>new os({color,transparent:!0,opacity,depthWrite:!1,depthTest,side:An,toneMapped:!1});
const ringGeo=new sd(.78,1,40),arrowGeo=new Ps,dotGeo=new nd(.07,12,8),nextMat=mat(4906624,.95,!0),laterMat=mat(16777215,.4,!0),dotMat=mat(16498468,1,!1);
arrowGeo.setAttribute("position",new it(new Float32Array([0,0,-1.1,.22,0,-.62,-.22,0,-.62]),3));
const ring=(m,size)=>{const r=new mt(ringGeo,m);return r.rotation.x=-Math.PI/2,r.scale.setScalar(size),r.renderOrder=4,r.frustumCulled=!1,r};
const mark=new td;mark.add(ring(nextMat,.45));const arrow=new mt(arrowGeo,nextMat);arrow.renderOrder=4,arrow.frustumCulled=!1,mark.add(arrow),mark.visible=!1,root.add(mark);
const dot=new mt(dotGeo,dotMat);dot.renderOrder=999,dot.frustumCulled=!1,dot.visible=!1,root.add(dot);const pool=[];
let owner=null,grid=null,cache=new Map,job=null,legs=null,legsKey="",planAt=-1/0,trim=-1,dirty=!1,rw=0,rh=0,disposed=!1;
const at=v=>({x:grid.x[v],y:grid.y[v]+__ppLift,z:grid.z[v]}),flat=a=>a.flatMap(p=>[p.x,p.y,p.z]);
const nearestOn=(path,p)=>{let bi=-1,bd=1/0;for(let i=0;i<path.length;i++){const v=path[i];if(Math.abs(grid.y[v]-p.y)>2)continue;const d=Math.hypot(grid.x[v]-p.x,grid.z[v]-p.z);d<bd&&(bd=d,bi=i)}return{i:bi,d:bd}};
const setLine=(l,pts)=>{if(pts.length<2){l.visible=!1;return}l.geometry.setPositions(flat(pts)),l.visible=!0};
function draw(p){const leg=legs[0];if(!leg){for(const l of lines)l.visible=!1;mark.visible=dot.visible=!1;for(const r of pool)r.visible=!1;return}
const {i}=nearestOn(leg.path,p),from=Math.max(0,i);if(dirty||from!==trim){trim=from;const pts=__ppSmooth(leg.path.slice(from).map(at));setLine(next,pts),setLine(shade,pts)}
if(!dirty)return;dirty=!1;const s=at(leg.spot),dx=leg.head.x-s.x,dz=leg.head.z-s.z;mark.position.set(s.x,s.y,s.z),mark.rotation.y=Math.atan2(-dx,-dz),mark.visible=!0;
leg.corner?(dot.position.set(leg.corner.x,leg.corner.y,leg.corner.z),dot.visible=!0):dot.visible=!1;
const rest=[];for(let k=1;k<legs.length;k++)for(const v of legs[k].path)rest.push(at(v));setLine(later,__ppSmooth(rest));
for(let k=1;k<legs.length||k<=pool.length;k++){let r=pool[k-1];if(k>=legs.length){r&&(r.visible=!1);continue}r||(r=ring(laterMat,.32),pool.push(r),root.add(r));const q=at(legs[k].spot);r.position.set(q.x,q.y,q.z),r.visible=!0}}
return{object:root,update(L,player,w,h){if(disposed)return;const info=L&&player?L.peekInfo?.():null;if(!info||!info.plan||!info.grid){root.visible=!1;return}
if(owner!==L||grid!==info.grid){owner=L,job=null,legs=null,legsKey="",planAt=-1/0,info.grid!==grid&&(grid=info.grid,cache=new Map)}
const killed=info.killed,steps=info.plan.steps.filter(s=>!s.unreachable&&!killed.has(s.spawnerId)),key=steps.map(s=>s.spawnerId).join(),p=player.position,now=performance.now();
legs&&legs.some(l=>killed.has(l.id))&&(legs=legs.filter(l=>!killed.has(l.id)),trim=-1,dirty=!0);
const off=legs&&legs[0]?nearestOn(legs[0].path,p).d:0,stale=legsKey!==key||player.grounded&&off>1.6&&now-planAt>600;
if(stale&&(!job||job.key!==key)){const start=(()=>{const v=grid.nearest(p,1.5,1.2,2.5);return v>=0?v:Ei(grid,p)})();
if(start>=0){const bots=steps.map(s=>({id:s.spawnerId,head:s.head,from:grid.nearest(s.from,1.2,1,1.6)}));job={key,gen:__aimPeekPlan(grid,(a,b)=>Fs(info.collision,a,b),info.eye,start,bots,cache)},planAt=now}}
if(job){const end=now+__ppBudget;do{const r=job.gen.next();if(r.done){legs=r.value,legsKey=job.key,job=null,trim=-1,dirty=!0;break}}while(performance.now()<end)}
if(!legs){root.visible=!1;return}(w!==rw||h!==rh)&&w>0&&h>0&&(rw=w,rh=h,lines.forEach(l=>l.material.resolution.set(w,h)));draw(p),root.visible=legs.length>0},
dispose(){if(disposed)return;disposed=!0,root.removeFromParent(),root.visible=!1;for(const l of lines)l.geometry.dispose(),l.material.dispose();for(const g of[ringGeo,arrowGeo,dotGeo,nextMat,laterMat,dotMat])g.dispose()}}}
`;
const EDITS = {
  'OkAdunfX.js': [
    ['fa=["killOrder","aimLine","nextBotXray","minimapBots"]', 'fa=["killOrder","aimLine","nextBotXray","peekPath","minimapBots"]'],
    ['rs={headLines:!1,killOrder:!1,aimLine:!1,nextBotXray:!1,minimapBots:!1}', 'rs={headLines:!1,killOrder:!1,aimLine:!1,nextBotXray:!1,peekPath:!1,minimapBots:!1}'],
    ['ao={headLines:!0,killOrder:!0,aimLine:!0,nextBotXray:!0,minimapBots:!0},Vi={easy:{...ao,/* next-bot-xray-v1: off until asked for */nextBotXray:!1},other:rs}',
      'ao={headLines:!0,killOrder:!0,aimLine:!0,nextBotXray:!0,peekPath:!0,minimapBots:!0},Vi={easy:{...ao,/* next-bot-xray-v1: off until asked for */nextBotXray:!1,/* peek-path-v1: off until asked for */peekPath:!1},other:rs}'],
    ['minimapBots:{label:"Bots on minimap"', LABEL + 'minimapBots:{label:"Bots on minimap"'],
    ['ds=ye(()=>ht.value.killOrder||ht.value.aimLine||ht.value.headLines||ht.value.nextBotXray)', 'ds=ye(()=>ht.value.killOrder||ht.value.aimLine||ht.value.headLines||ht.value.nextBotXray||ht.value.peekPath)'],
    ['go=ye(()=>({numbers:ht.value.killOrder,aimLine:ht.value.aimLine,headLines:ht.value.headLines,nextBotXray:ht.value.nextBotXray}))', 'go=ye(()=>({numbers:ht.value.killOrder,aimLine:ht.value.aimLine,headLines:ht.value.headLines,nextBotXray:ht.value.nextBotXray,peekPath:ht.value.peekPath}))'],
    ['const Ry={numbers:!0,aimLine:!0,headLines:!0,nextBotXray:!1}', 'const Ry={numbers:!0,aimLine:!0,headLines:!0,nextBotXray:!1,peekPath:!1}'],
    ['let p=-1/0,v=-1/0,f="",m=!1;', 'let p=-1/0,v=-1/0,f="",m=!1,__ppLast=null,__ppEye=null;'],
    ['[...g.remaining].some(x=>P.has(x))||b(I,g.killed)', '[...g.remaining].some(x=>P.has(x))||(__ppLast=I,b(I,g.killed))'],
    ['plan:()=>c,numberOf:', 'plan:()=>c,/* peek-path-v1 */peekInfo:()=>({plan:__ppLast??c,killed:A(),grid:a?a.grid():null,collision:t,eye:__ppEye??=mo(e.rules.weapon).eyeHeightStand}),numberOf:'],
    ['$?.__aimXray?.(gs.nextBotXray&&t.botOrder?.current.nextId!=null?[t.botOrder.current.nextId]:null);',
      '$?.__aimXray?.(gs.nextBotXray&&t.botOrder?.current.nextId!=null?[t.botOrder.current.nextId]:null);/* peek-path-v1 */(gs.peekPath||r.__aimPP)&&((r.__aimPP??=(()=>{const q=__aimPeekPath();r.scene.add(q.object);return q})()),typeof r.renderer.getSize=="function"&&r.renderer.getSize(pn),r.__aimPP.update(gs.peekPath&&t.phase.current!=="result"?Ln:null,ce.player,pn.x,pn.y));'],
    ['Tt?.dispose(),Tt=null', 'Tt?.dispose(),Tt=null,/* peek-path-v1 */r.__aimPP?.dispose(),r.__aimPP=null'],
    ['function __aimGuideLine(){', HELPER + 'function __aimGuideLine(){'],
  ],
};
function transform(name, s) {
  for (const [before, after] of EDITS[name]) {
    const patched = s.split(after).length - 1;
    if (patched === 1) continue;
    const matches = s.split(before).length - 1;
    if (patched || matches !== 1) throw new Error(`${name}: expected 1 match, got ${patched || matches}: ${before.slice(0, 70)}`);
    s = s.replace(before, () => after);
  }
  return s;
}
// The bundle without this patch (each edit must be there exactly once), so tests of earlier patches can check theirs.
function unpatch(name, s) {
  for (const [before, after] of [...(EDITS[name] || [])].reverse()) {
    if (s.split(after).length - 1 !== 1) throw new Error(`${name}: patched text missing: ${after.slice(0, 70)}`);
    s = s.replace(after, () => before);
  }
  return s;
}
module.exports = { transform, unpatch, EDITS, HELPER };
if (require.main === module) for (const dir of ['app/site/next/js', 'app/site/_assets/r20261021-1/next/js']) for (const name of Object.keys(EDITS)) {
  const p = path.join(__dirname, '..', dir, name), s = fs.readFileSync(p, 'utf8'), out = transform(name, s);
  if (out === s) { console.log('already patched', p); continue; }
  fs.writeFileSync(p, out); console.log('patched', p);
}
