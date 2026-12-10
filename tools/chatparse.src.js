/* ---- Paste from chat: turns copied WhatsApp messages into Week+1 jobs and materials ----
   Pure functions (no DOM): chatParse(text, ctx) -> {jobs:[...], mats:[...], notes:[...]}
   ctx = {vessels:[names], today:Date, people:{raw:name}} */
const CP_UNITS={pcs:"pcs",pc:"pcs",piece:"pcs",pieces:"pcs",nos:"pcs",no:"pcs",x:"pcs",box:"box",boxes:"box",bx:"box",pair:"pair",pairs:"pair",prs:"pair",set:"set",sets:"set",roll:"roll",rolls:"roll",l:"L",ltr:"L",ltrs:"L",litre:"L",litres:"L",liter:"L",liters:"L",kg:"kg",kgs:"kg",m:"m",mtr:"m",mtrs:"m",meter:"m",meters:"m",metre:"m",metres:"m",bottle:"bottle",bottles:"bottle",btl:"bottle",can:"can",cans:"can",tin:"tin",tins:"tin",pail:"pail",pails:"pail",drum:"drum",drums:"drum",bag:"bag",bags:"bag",pack:"pack",packs:"pack",pkt:"pack",unit:"unit",units:"unit",sheet:"sheet",sheets:"sheet",carton:"carton",cartons:"carton",ctn:"carton",length:"length",lengths:"length",gal:"gal",tube:"tube",tubes:"tube",dozen:"dozen"};
const CP_SPEC=/^(mm|cm|inch|in|"|w|watt|watts|v|volt|volts|btu|amp|amps|a|hp|kw|kva|micron|ton|tons|t|mah|ah|psi|bar|deg|°)$/i;
const CP_WORDNUM={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,twelve:12,twenty:20};
const CP_PLACES=[["barge berth","Barge berth"],["warehouse","Warehouse"],["shore side","Shore side"],["shoreside","Shore side"],["workshop","Workshop"],["slipway","Slipway"],["office","Office"],["yard","Yard"]];
const CP_PEOPLE={"captainjohnfanai":"Capt. John Fanai","henslymahuri":"Hensly Mahuri","rydanielselei":"Ry","karlquicoy":"Karl","+6785448139":"Nickson Bule","6785448139":"Nickson Bule"};
const CP_FIX=[[/\bair\s*corn\b/gi,"air con"],[/\bair\s*cond\b/gi,"air con"],[/\bflourescent\b/gi,"fluorescent"],[/\bflorescent\b/gi,"fluorescent"],[/^mob$/i,"Mop"],[/\bmachinerys\b/gi,"machinery"],[/\bequipments\b/gi,"equipment"],[/\bhouse\s+keeping\b/gi,"housekeeping"],[/\bwarehaouse\b/gi,"warehouse"],[/\bdics\b/gi,"disc"]];
const cpFix=s=>{s=String(s||"").trim();for(const[a,b]of CP_FIX)s=s.replace(a,b);return s.charAt(0).toUpperCase()+s.slice(1)};
const cpStems=s=>new Set(String(s||"").toLowerCase().split(/[^a-z]+/).filter(w=>w.length>=4&&!/^(with|from|that|this|will|need|around|lying|down|area|work|works|next|week|items?|list|for|the|and|all|any|make|sure|good)$/.test(w)).map(w=>w.slice(0,5)));
const cpNorm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
function cpLev(a,b){if(a===b)return 0;const m=a.length,n=b.length;if(!m||!n)return m||n;let p=Array.from({length:n+1},(_,i)=>i);for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c}return p[n]}
const cpCore=s=>cpNorm(String(s).replace(/^\s*(vessel\s*[:\-]?|tag|tug|barge|lct|mv|m\/v|tb|for)\s+/i,"").replace(/^\s*(tug|barge|lct|mv)\s+/i,""));
function cpTitle(s){return String(s).toLowerCase().replace(/(^|[\s(\/-])([a-z])/g,(m,a,b)=>a+b.toUpperCase())}
function cpPerson(raw,people){const r=String(raw||"").replace(/^[~\s]+/,"").trim();const k=cpNorm(r).replace(/\d+$/,"");const k2=cpNorm(r);
  const P={...CP_PEOPLE,...(people||{})};if(P[k2])return P[k2];if(P[k])return P[k];
  if(/^\+?[\d\s]+$/.test(r))return r;return r.replace(/\d+$/,"").trim()}
/* which vessel / place a short heading line names, or null */
function cpVessel(line,vessels){
  let t=String(line||"").replace(/[*_~]/g,"").replace(/[:\-–]\s*$/,"").trim();if(!t||t.length>40)return null;
  const explicit=/^\s*(vessel|tag|tug|barge|lct|mv)\b/i.test(t);t=t.replace(/^\s*vessel\s*[:\-]?\s*/i,"");
  for(const [k,v] of CP_PLACES)if(cpNorm(t)===cpNorm(k))return{vessel:"Shore side",place:v};
  const c=cpCore(t);if(!c)return null;
  let best=null,bd=99;for(const v of vessels){const vc=cpCore(v);if(!vc)continue;const d=cpLev(c,vc);if(d<bd){bd=d;best=v}}
  if(best&&bd<=Math.max(1,Math.floor(cpCore(best).length/5)))return{vessel:best};
  if(explicit&&t.split(/\s+/).length<=4)return{vessel:cpTitle(t.replace(/^\s*tag\s+/i,"Tug "))};
  return null}
/* split a material line into one or more {name, qty, unit, qtyGiven} */
function cpMaterials(line){
  let s=String(line).replace(/^[\s*•·‧\-–•]+/,"").replace(/^\d+[.)]\s+/,"").replace(/^(please\s+)?(need(ed)?|requesting|request|requires?|required|supply|get)\s+(of\s+)?/i,"").trim();if(!s)return[];
  s=s.replace(/^(\d+(?:\.\d+)?\s*[a-z]*)\s+of\s+/i,"$1 ");
  s=s.replace(/(\d)\s*[x×]\s*(?=\d)/gi,"$1 x ");
  const toks=s.match(/\S+/g)||[];const out=[];let cur=[],q=null,u="";
  const flush=()=>{const name=cur.join(" ").replace(/^[\s,;:\-–]+|[\s,;:\-–]+$/g,"").trim();if(name)out.push({name,qty:q==null?1:q,unit:u||"pcs",qtyGiven:q!=null});cur=[];q=null;u=""};
  const clean=t=>t.toLowerCase().replace(/[.,;:)]+$/,"").replace(/^\(/,"");
  for(let i=0;i<toks.length;i++){const t=toks[i],low=clean(t),nx=clean(toks[i+1]||"");let m;
    if(q==null&&(m=low.match(/^[x×](\d+(?:\.\d+)?)$/))){q=+m[1];if(cur.length)flush();continue}
    if(q==null&&(m=low.match(/^(\d+(?:\.\d+)?)[x×]$/))){if(cur.length)flush();q=+m[1];continue}
    if(low==="size"&&/^\d/.test(nx)){cur.push(t,toks[i+1]);i++;continue}
    if((m=low.match(/^(\d+(?:\.\d+)?)([a-z]+)$/))&&CP_UNITS[m[2]]&&m[2]!=="x"&&(m[2]!=="m"||!cur.length)){
      if(q==null){q=+m[1];u=CP_UNITS[m[2]];if(cur.length)flush()}else cur.push(t);continue}
    const isNum=/^\d+(?:\.\d+)?$/.test(low),wn=!cur.length&&q==null&&CP_WORDNUM[low]!=null;
    if((isNum||wn)&&q==null){const n=wn?CP_WORDNUM[low]:+low;
      if(nx&&CP_SPEC.test(nx)){cur.push(t);continue}
      if(nx==="x"||nx==="×"){if(cur.length)flush();q=n;i++;continue}
      if(nx&&CP_UNITS[nx]){q=n;u=CP_UNITS[nx];i++;if(cur.length)flush();continue}
      if(!cur.length){q=n;continue}
      q=n;flush();continue}
    cur.push(t)}
  if(cur.length&&q==null&&out.length&&(/^(size|for|\(|with|-)/i.test(cur[0])||cur.length<=2)){out[out.length-1].name+=" "+cur.join(" ");cur=[]}
  flush();return out}
const CP_SKIP=/^(jobs?\s*(for|next)|next\s*week|work\s*plans?|items?\s*:?$|hi\b|hello|good\s*(morning|afternoon|day)|thanks?|thank\s*you|noted|ok(ay)?\b|regards)/i;
const CP_MATHEAD=/(materials?|tools?|spares?|consumables?)\b.*(list|need|for|required)|\blist of (materials|tools|items)|^materials?\b|^tools?\b/i;
const CP_JOBVERB=/\b(install|installation|repair|replace|change|fix|check|service|clean|paint|weld|remove|secure|lash|house\s*keeping|housekeeping|inspect|standby|tidy|cut|reposition|prepare|get|finish|overhaul|test|grease|top\s*up|mount|fabricate|survey)\b/i;
function cpParseHeader(l){
  let m=l.match(/^\[([^\]]+)\]\s*([^:]{1,60}?):\s?(.*)$/);if(m)return{stamp:m[1],sender:m[2],rest:m[3]};
  m=l.match(/^(\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}),?\s+(\d{1,2}:\d{2}(?:\s?[ap]\.?m\.?)?)\s+[-–]\s+([^:]{1,60}?):\s?(.*)$/i);if(m)return{stamp:m[1]+" "+m[2],sender:m[3],rest:m[4]};
  return null}
function cpDate(stamp,today){const m=String(stamp).match(/(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})/);if(!m)return null;let y=+m[3];if(y<100)y+=2000;
  const a=new Date(y,+m[1]-1,+m[2]),b=new Date(y,+m[2]-1,+m[1]);const ok=d=>!isNaN(d)&&d<=new Date(today.getTime()+864e5);
  const c=[a,b].filter((d,i)=>ok(d)&&(i===0?+m[1]<=12:+m[2]<=12));if(!c.length)return null;c.sort((x,y)=>Math.abs(today-x)-Math.abs(today-y));return c[0]}
function chatParse(text,ctx){
  ctx=ctx||{};const vessels=ctx.vessels||[];const today=ctx.today||new Date();
  const msgs=[];let curMsg=null;
  for(const raw of String(text||"").replace(/\r/g,"").split("\n")){const h=cpParseHeader(raw.trim());
    if(h){curMsg={sender:h.sender,date:cpDate(h.stamp,today),lines:[h.rest]};msgs.push(curMsg)}
    else{if(!curMsg){curMsg={sender:"",date:null,lines:[]};msgs.push(curMsg)}curMsg.lines.push(raw)}}
  const jobs=[],mats=[],notes=[],groups=[];
  for(const msg of msgs){
    const who=msg.sender?cpPerson(msg.sender,ctx.people):"";const whoRaw=String(msg.sender||"").replace(/^[~\s]+/,"").trim();
    let ves=null,place="",mode="jobs",group="",lastJob=null;
    const L=msg.lines.map(x=>String(x).replace(/\u200e|\u200f/g,"").trim());
    for(let li=0;li<L.length;li++){const l=L[li];if(!l)continue;
      const plain=l.replace(/[*_~]/g,"").trim();
      if(/^(note|nb|remarks?)\s*[:\-]/i.test(plain)){notes.push({text:plain,who,vessel:ves,place});const mm=plain.match(/[x×]\s*(\d+)/i);if(mm){for(const g of groups)if(g.who===who&&plain.toLowerCase().includes(g.name.toLowerCase()))g.mult=+mm[1]}continue}
      const v=(plain.length<=40&&!/\d+\s*(pcs?|x|box|pairs?)\b/i.test(plain))?cpVessel(plain,vessels):null;
      const capsHead=plain.length<=30&&/^[A-Z][A-Z\s&\/-]+:?$/.test(plain);
      if(v){ves=v.vessel;place=v.place||"";if(!/material|tool/i.test(plain))mode=mode==="mats"&&!/^\s*(vessel|tag|tug)/i.test(plain)?mode:"jobs";group="";continue}
      if(capsHead&&!CP_MATHEAD.test(plain)){ves=ves&&!place?ves:"Shore side";place=cpTitle(plain.replace(/:$/,""));mode="jobs";continue}
      if(CP_MATHEAD.test(plain)&&plain.length<=60&&!/^\s*(\d+[.)]|[-•*·‧])/.test(plain)){mode="mats";group="";continue}
      if(CP_SKIP.test(plain)||/:\s*$/.test(plain)&&plain.length<=40&&!/^\s*(\d+[.)]|[-•*·‧])/.test(plain)){continue}
      const body=plain.replace(/^[\s*•·‧\-–•]+/,"").replace(/^\d+[.)]\s*/,"").trim();if(!body)continue;
      if(mode==="mats"){
        if(CP_UNITS[body.toLowerCase().replace(/[.,]$/,"")]&&mats.length){const pm=mats[mats.length-1];pm.unit=CP_UNITS[body.toLowerCase().replace(/[.,]$/,"")];pm.qtyGiven=true;continue}
        const numbered=/^\s*\d+[.)]\s+/.test(plain);const ms=cpMaterials(body);
        let nxt="";for(let k=li+1;k<L.length;k++)if(L[k]){nxt=L[k];break}
        if(numbered&&ms.length===1&&!ms[0].qtyGiven&&!/\d/.test(body)&&(body.split(/\s+/).length<=6||nxt&&!/^\s*\d+[.)]/.test(nxt))){group=body;groups.push({name:body,who,mult:1});continue}
        for(const m of ms)mats.push({...m,name:cpFix(m.name),who,whoRaw,vessel:ves,place,group,date:msg.date});continue}
      if(!ves&&!/^\s*(\d+[.)]|[-•*·‧])/.test(plain)&&!CP_JOBVERB.test(body)&&!/^\d/.test(body))continue;
      const job={title:body,vessel:ves||"",place,who,whoRaw,date:msg.date,notes:[],pri:/cyclone|urgent|asap|emergency|safety|leak/i.test(body)?"H":"M"};
      const lead=body.match(/^(\d+)\s*[x×]\s*/i)||body.match(/^(\d+)\s+(?=\D)/i)||body.match(/^(?:install(?:ation)?\s+(?:of\s+)?|supply\s+(?:of\s+)?|need\s+)(\d+)\s+(?:new\s+)?/i);
      if(lead){const ms=cpMaterials(body.replace(/^(?:install(?:ation)?\s+(?:of\s+)?|supply\s+(?:of\s+)?|need\s+)/i,"").replace(/^(\d+)\s+new\s+/i,"$1 "));
        if(ms.length){job.title=CP_JOBVERB.test(body)?body:"Install "+body;for(const m of ms)mats.push({...m,name:cpFix(m.name),who,whoRaw,vessel:ves,place,group:"",date:msg.date,forJob:job})}}
      job.title=cpFix(job.title);
      jobs.push(job);lastJob=job}
  }
  for(const j of jobs){if(!j.vessel)j.vessel=""}
  const out=[];const byGroup=new Map();
  for(const m of mats){if(m.forJob){out.push(m);continue}const k=m.who+"|"+m.group;if(!byGroup.has(k))byGroup.set(k,[]);byGroup.get(k).push(m)}
  for(const [k,list] of byGroup){const g=groups.find(x=>x.who+"|"+x.name===k);const mult=g?g.mult:1;
    const cand=jobs.filter(j=>j.who===list[0].who&&(!list[0].vessel||j.vessel===list[0].vessel));
    const key=list[0].group||list.map(m=>m.name).join(" ");const ks=cpStems(key);
    const scored=cand.map((j,i)=>{const js=cpStems(j.title);let sc=0;ks.forEach(w=>{if(js.has(w))sc++});return{j,sc,i}}).filter(x=>x.sc>0).sort((a,b)=>b.sc-a.sc||a.i-b.i);
    const pick=[];for(const x of scored){if(pick.length>=mult)break;if(pick.some(p=>p.place===x.j.place&&p.vessel===x.j.vessel))continue;pick.push(x.j)}
    if(!pick.length){for(const m of list)out.push({...m,forJob:null});continue}
    for(const j of pick)for(const m of list)out.push({...m,forJob:j,vessel:j.vessel,place:j.place})}
  return{jobs,mats:out,notes,groups,messages:msgs.length}}
if(typeof module!=="undefined")module.exports={chatParse,cpMaterials,cpVessel,cpPerson,cpDate};
