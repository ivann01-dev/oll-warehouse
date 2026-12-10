/* ---- Paste from chat: UI (Week+1 maintenance) ---- */
let cpRes=null,cpDone=null;
const CP_SANTO=it=>it&&it.wh==="Santo";
const cpStem=w=>{w=w.toLowerCase().replace(/s$/,"");return w.slice(0,5)};
const cpStemSet=s=>new Set(String(s||"").toLowerCase().split(/[^a-z]+/).filter(w=>w.length>=3&&!/^(with|for|and|the|new|size|from|each|per|type|set|pcs|watt|piece)$/.test(w)).map(cpStem));
function cpMatchStock(name){
  const m=matchItem({description:name});if(m){const it=S.items.get(m.id);if(it)return it}
  const ns=cpStemSet(name);if(!ns.size)return null;let best=null,bs=0,bh=0;
  for(const it of S.items.values()){const is=cpStemSet(it.name+" "+(it.spec||""));let hit=0;ns.forEach(w=>{if(is.has(w))hit++});
    const sc=hit/ns.size;if(hit<Math.min(2,ns.size)||sc<0.5)continue;
    const pv=CP_SANTO(it)?0:1,have=Number(it.qty)||0;
    if(sc>bs||sc===bs&&(pv>bh||pv===bh&&have>(Number(best?.qty)||0))){best=it;bs=sc;bh=pv}}
  return best}
function cpStock(m){const it=m.itemId?S.items.get(m.itemId):null;const q=Number(m.qty)||0;
  if(!it)return{k:"none",t:"Not in stock",cls:"short"};const have=Number(it.qty)||0;
  if(CP_SANTO(it))return{k:"none",t:"Santo only ("+fmtQ(have)+")",cls:"ord"};
  if(have<=0)return{k:"none",t:"Not in stock",cls:"short"};
  if(have>=q)return{k:"ok",t:"In stock ("+fmtQ(have)+")",cls:"ok"};
  return{k:"part",t:"Short – "+fmtQ(have)+" of "+fmtQ(q),cls:"ord"}}
function cpVessels(){return[...new Set([...fleetNames(),"Shore side"])]}
function cpWeekOpts(sel){let h="";for(let i=0;i<4;i++){const k=wkAdd(wkKey(Date.now()),i);h+=`<option value="${k}"${k===sel?" selected":""}>${esc(wkRel(k))} · ${esc(wkDates(k))}</option>`}return h}
function openPaste(){if(!writeGuard())return;cpRes=null;cpDone=null;
  $("#cpText").value="";$("#cpWeek").innerHTML=cpWeekOpts(mWeek||wkAdd(wkKey(Date.now()),1));$("#cpStatus").textContent="";$("#cpPrev").innerHTML="";$("#cpMr").innerHTML="";
  $("#cpShotWrap").hidden=!sampleFn;$("#cpGo").hidden=true;$("#cpStep1").hidden=false;$("#dlgPaste").showModal();setTimeout(()=>$("#cpText").focus(),50)}
function cpSetStatus(t,err){const s=$("#cpStatus");s.textContent=t||"";s.classList.toggle("err",!!err)}
function cpRead(){const txt=$("#cpText").value;if(!txt.trim()){cpSetStatus("Paste the WhatsApp messages first.",true);return}
  const r=chatParse(txt,{vessels:cpVessels(),today:new Date()});const wk=$("#cpWeek").value;
  r.jobs.forEach(j=>{j.on=true;j.week=wk;j.dup=S.mjobs.some(x=>x.week===wk&&norm(x.vessel)===norm(j.vessel)&&x.status!=="cancelled"&&(norm(x.title)===norm(j.title)||similarity(x.title,j.title)>=0.8));if(j.dup)j.on=false});
  r.mats.forEach(m=>{const it=cpMatchStock(m.name);m.itemId=it?it.id:"";m.ji=m.forJob?r.jobs.indexOf(m.forJob):-1});
  cpRes=r;if(!r.jobs.length&&!r.mats.length){cpSetStatus("No jobs found. Copy the messages from WhatsApp (long-press → Copy) and paste them here.",true);$("#cpPrev").innerHTML="";$("#cpGo").hidden=true;return}
  const d=r.jobs.filter(j=>j.dup).length;cpSetStatus(`Found ${r.jobs.length} job${r.jobs.length===1?"":"s"} and ${r.mats.length} material line${r.mats.length===1?"":"s"} in ${r.messages} message${r.messages===1?"":"s"}.${d?` ${d} already registered (left unticked).`:""} Check them, then press Register.`);cpDraw()}
function cpDraw(){const r=cpRes;if(!r)return;const vl=cpVessels().map(v=>`<option value="${esc(v)}">`).join("");
  const jobOpt=sel=>`<option value="-1">— not linked —</option>`+r.jobs.map((j,i)=>`<option value="${i}"${i===sel?" selected":""}>${i+1}. ${esc((j.place||j.vessel||"?")+" – "+j.title.slice(0,50))}</option>`).join("");
  const matsOf=i=>r.mats.filter(m=>m.ji===i);
  $("#cpPrev").innerHTML=`<datalist id="cpVesList">${vl}</datalist>
   <h3 class="cp-h">Jobs</h3><div class="tbl-wrap"><table class="cp-t"><thead><tr><th></th><th>#</th><th>Vessel / place</th><th>Job</th><th>Assigned to</th><th>Priority</th><th>Materials</th></tr></thead><tbody>${r.jobs.map((j,i)=>`<tr class="${j.on?"":"cp-off"}">
     <td><input type="checkbox" class="chk" data-cpon="${i}"${j.on?" checked":""} aria-label="Register job ${i+1}"></td><td class="sub">${i+1}</td>
     <td style="min-width:150px"><input class="tbl-inp" list="cpVesList" data-cpj="${i}" data-k="vessel" value="${esc(j.vessel)}" placeholder="Vessel (required)" style="${j.vessel?"":"border-color:var(--bad)"}">${j.place?`<div class="sub" style="margin-top:3px"><input class="tbl-inp" data-cpj="${i}" data-k="place" value="${esc(j.place)}" placeholder="Place / equipment"></div>`:""}</td>
     <td style="min-width:260px"><input class="tbl-inp" data-cpj="${i}" data-k="title" value="${esc(j.title)}">${j.dup?`<div class="sub" style="color:var(--bad)">Already registered for this week</div>`:""}</td>
     <td style="min-width:130px"><input class="tbl-inp" data-cpj="${i}" data-k="who" value="${esc(j.who)}" list="mPeopleList"></td>
     <td><select class="tbl-inp" data-cpj="${i}" data-k="pri"><option value="H"${j.pri==="H"?" selected":""}>High</option><option value="M"${j.pri==="M"?" selected":""}>Medium</option><option value="L"${j.pri==="L"?" selected":""}>Low</option></select></td>
     <td>${matsOf(i).map(m=>{const s=cpStock(m);return `<span class="pc ${s.cls}" title="${esc(s.t)}">${esc(m.name)} ×${fmtQ(m.qty)}</span>`}).join(" ")||`<span class="sub">—</span>`}</td></tr>`).join("")}</tbody></table></div>
   ${r.mats.length?`<h3 class="cp-h">Materials</h3><div class="tbl-wrap"><table class="cp-t"><thead><tr><th>For job</th><th>Material</th><th class="num">Qty</th><th>Unit</th><th>Warehouse item</th><th>Stock</th><th></th></tr></thead><tbody>${r.mats.map((m,k)=>{const s=cpStock(m);return `<tr>
     <td style="min-width:200px"><select class="tbl-inp" data-cpm="${k}" data-k="ji">${jobOpt(m.ji)}</select></td>
     <td style="min-width:170px"><input class="tbl-inp" data-cpm="${k}" data-k="name" value="${esc(m.name)}"></td>
     <td class="num"><input class="tbl-inp n" type="number" min="0" step="any" data-cpm="${k}" data-k="qty" value="${m.qty}" style="width:70px;min-width:60px"></td>
     <td><input class="tbl-inp" data-cpm="${k}" data-k="unit" value="${esc(m.unit)}" style="width:70px;min-width:60px"></td>
     <td style="min-width:200px"><select class="tbl-inp" data-cpm="${k}" data-k="itemId">${itemOptions(m.itemId,"— not in warehouse items —")}</select></td>
     <td><span class="pc ${s.cls}">${esc(s.t)}</span></td><td><button type="button" class="btn sm" data-cpx="${k}" aria-label="Remove line">×</button></td></tr>`}).join("")}</tbody></table></div>`:""}
   ${r.notes.length?`<div class="notice" style="margin-top:10px">${r.notes.map(n=>esc((n.who?n.who+": ":"")+n.text)).join("<br>")}</div>`:""}`;
  const on=r.jobs.filter(j=>j.on).length;const g=$("#cpGo");g.hidden=false;g.disabled=!on;g.textContent=`Register ${on} job${on===1?"":"s"}`;
  const box=$("#cpPrev");
  box.querySelectorAll("[data-cpon]").forEach(c=>c.onchange=()=>{r.jobs[+c.dataset.cpon].on=c.checked;cpDraw()});
  box.querySelectorAll("[data-cpj]").forEach(el=>el.onchange=()=>{r.jobs[+el.dataset.cpj][el.dataset.k]=el.value.trim();if(el.dataset.k==="vessel")cpDraw()});
  box.querySelectorAll("[data-cpm]").forEach(el=>el.onchange=()=>{const m=r.mats[+el.dataset.cpm],k=el.dataset.k;
    if(k==="ji")m.ji=+el.value;else if(k==="qty")m.qty=Number(el.value)||0;else if(k==="name"){m.name=el.value.trim();if(!m.itemId){const it=cpMatchStock(m.name);m.itemId=it?it.id:""}}else m[k]=el.value;cpDraw()});
  box.querySelectorAll("[data-cpx]").forEach(b=>b.onclick=()=>{r.mats.splice(+b.dataset.cpx,1);cpDraw()})}
async function cpRegister(){const r=cpRes;if(!r||!writeGuard())return;const jobs=r.jobs.map((j,i)=>({j,i})).filter(x=>x.j.on);
  const miss=jobs.filter(x=>!x.j.vessel||!x.j.title);if(miss.length){cpSetStatus("Fill in the vessel and job for every ticked row (marked in red).",true);return}
  const btn=$("#cpGo");btn.disabled=true;btn.textContent="Registering…";
  let n=Number((nextJobNo().match(/\d+/)||[1])[0]);const made=[];
  try{for(const {j,i} of jobs){const parts=r.mats.filter(m=>m.ji===i&&m.name).map(m=>{const it=m.itemId?S.items.get(m.itemId):null;return{issued:0,itemId:it?it.id:"",name:it?it.name:m.name,asked:m.name,qty:Number(m.qty)||0,sku:it?it.sku:"",unit:m.unit||it?.unit||"pcs"}});
      const no="MJ-"+String(n++).padStart(4,"0");const when=j.date?fmtD(j.date):"";
      const doc={assignee:j.who||"",by:S.uid||"",createdAt:Date.now(),day:"",equipment:j.place||"",hours:null,no,notes:"From chat"+(j.whoRaw?": "+j.whoRaw:"")+(when?" ("+when+")":""),parts,priority:j.pri||"M",status:"planned",title:j.title,type:/^(check|inspect)/i.test(j.title)?"Inspection":/(repair|fix|replace)/i.test(j.title)?"Corrective / repair":"",updatedAt:Date.now(),vessel:j.vessel,week:j.week,source:"chat"};
      const ref=await db.collection("maintJobs").add(doc);made.push({id:ref.id,...doc,_i:i})}
    mWeek=jobs[0].j.week;cpDone=made;toast(`Registered ${made.length} job${made.length===1?"":"s"} for ${wkRel(mWeek)}`);render();cpDrawMr()}
  catch(e){cpSetStatus(`Stopped after ${made.length} job(s): ${e.message||e.code}`,true);btn.disabled=false;btn.textContent="Register the rest"}}
/* ---- MRs for materials (one per requester + vessel/place), in the PR register format ---- */
function mrVes(j){if(norm(j.vessel)==="shoreside"&&j.equipment)return cpTitle(j.equipment);let v=String(j.vessel||"").replace(/^(tug|barge|lct|mv)\s+/i,"");if(/^barge berth$/i.test(j.vessel))v="Barge Berth";if(/^farm\s*cove$/i.test(v))v="Farm Cove";return v}
function cpMrGroups(){const G=new Map();for(const j of (cpDone||[])){if(!j.parts.length)continue;const k=(j.assignee||"?")+"|"+mrVes(j);if(!G.has(k))G.set(k,{who:j.assignee||"",ves:mrVes(j),jobs:[],lines:[]});const g=G.get(k);g.jobs.push(j);
    for(const p of j.parts){const ex=g.lines.find(l=>l.itemId&&l.itemId===p.itemId||!p.itemId&&!l.itemId&&norm(l.name)===norm(p.name));if(ex){ex.qty+=p.qty;continue}g.lines.push({...p})}}
  return[...G.values()]}
function cpMrText(g,no){const L=[];let need=[];g.lines.forEach((p,i)=>{const s=cpStock(p);let t=`${i+1}. ${cpTitle(p.asked||p.name)} - ${fmtQ(p.qty)} ${p.unit||"pcs"}`;
    if(s.k==="ok")t+=" - available in our warehouse";else if(s.k==="part"){t+=" - partially available in our warehouse, balance for procurement";need.push(i+1)}else need.push(i+1);L.push(t)});
  const tag=g.who||"…";const last=need.length===0?`@${tag} items are available in our warehouse, can we ask one of your team to withdraw at the warehouse?`:need.length===g.lines.length?"@roy kindly please proceed with the items for procurement":`@roy kindly please proceed with item no. ${need.length===1?need[0]:need.slice(0,-1).join(", ")+" and "+need[need.length-1]} for procurement`;
  return `${no} / P2\n@${tag} acknowledged\nVessel: ${g.ves||"(please confirm)"}\nItems:\n${L.join("\n")}\n\n${last}`}
function cpMrNo(seq){const d=new Date();return "MR-"+String(d.getDate()).padStart(2,"0")+String(d.getMonth()+1).padStart(2,"0")+"-"+seq}
function cpDrawMr(){$("#cpStep1").hidden=true;$("#cpGo").hidden=true;const gs=cpMrGroups();
  const done=`<div class="notice good"><b>${cpDone.length} job${cpDone.length===1?"":"s"} registered</b> for ${esc(wkRel(cpDone[0].week))} (${esc(cpDone[0].no)} to ${esc(cpDone[cpDone.length-1].no)}).</div>`;
  if(!gs.length){$("#cpPrev").innerHTML=done;$("#cpMr").innerHTML=`<p class="sub">No materials were listed, so no MR is needed.</p>`;return}
  const start=(Number(S.settings.mrLast)||0)+1;
  $("#cpPrev").innerHTML=done;
  $("#cpMr").innerHTML=`<div class="panel-h" style="padding:0;border:0"><h3 class="cp-h" style="margin:0">Material requests (MR)</h3><label class="split sub">First MR running no. <input class="inp" id="cpMrSeq" type="number" min="1" value="${start}" style="width:90px"></label></div>
   <p class="sub">One MR per requester and vessel. Check the running number against the last MR in your PR register, then <b>Copy</b> and paste it into <b>OLL MATERIAL/SPARE REQUEST</b>. Your PR register check picks posted MRs up from the group.</p>
   <div id="cpMrList"></div>`;
  const draw=()=>{const s0=Number($("#cpMrSeq").value)||start;$("#cpMrList").innerHTML=gs.map((g,i)=>{const no=cpMrNo(s0+i);return `<div class="cp-mr"><div class="split" style="justify-content:space-between"><b>${esc(no)} · ${esc(g.who||"?")} · ${esc(g.ves)}</b><button type="button" class="btn sm primary" data-cpcopy="${i}">Copy</button></div><pre class="cp-pre" id="cpMrT${i}">${esc(cpMrText(g,no))}</pre></div>`}).join("");
    $("#cpMrList").querySelectorAll("[data-cpcopy]").forEach(b=>b.onclick=async()=>{const i=+b.dataset.cpcopy,g=gs[i],no=cpMrNo((Number($("#cpMrSeq").value)||start)+i),txt=cpMrText(g,no);
      let ok=false;try{await navigator.clipboard.writeText(txt);ok=true}catch{const r=document.createRange();r.selectNodeContents($("#cpMrT"+i));const sel=getSelection();sel.removeAllRanges();sel.addRange(r)}
      b.textContent=ok?"Copied ✓":"Selected – press Ctrl+C";
      try{const seq=Number(no.split("-").pop());if(seq>(Number(S.settings.mrLast)||0))await db.doc("settings/general").set({...S.settings,mrLast:seq});
        for(const j of g.jobs)if(!String(j.notes||"").includes(no)){j.notes=no+" · "+(j.notes||"");await db.doc("maintJobs/"+j.id).update({notes:j.notes,updatedAt:Date.now()})}}catch{}})};
  $("#cpMrSeq").oninput=draw;draw()}
/* ---- screenshots: Claude reads them into the same text format ---- */
async function cpShots(files){if(!sampleFn){cpSetStatus("Reading screenshots needs Claude, which isn't available in this view. Copy the text from WhatsApp instead.",true);return}
  try{const lim=await sampleFn.limits().catch(()=>null);const maxImg=lim?.images?Math.min(lim.images.maxCount,5):0;
    const images=await photosFrom(files,maxImg,t=>toast(t));if(!images.length){cpSetStatus("No screenshot found.",true);return}
    cpSetStatus("Claude is reading the screenshot"+(images.length>1?"s":"")+"… usually 10–30 seconds.");
    const today=new Date();const prompt=`These are screenshots of WhatsApp group messages about next week's maintenance jobs and the materials needed. Transcribe EVERY message exactly, in order, in this format:
[<time>, <date as M/D/YYYY>] <sender name exactly as shown>: <first line of the message>
<remaining lines of the same message, exactly as written: keep numbering, bullets, line breaks and spelling>
Work out each message's date from the chat's date labels (Today = ${today.getMonth()+1}/${today.getDate()}/${today.getFullYear()}, Yesterday, weekday names = the most recent such day); if there is no label, use today's date. If the sender name is a phone number, write the number. Output only the transcript, nothing else.`;
    let a;try{a=await sampleFn(prompt,{images})}catch(e){cpSetStatus(sampleErr(e),true);return}
    const t=String(a?.text||"").replace(/^```[a-z]*\n?|```$/g,"").trim();if(!t){cpSetStatus("Nothing could be read from the screenshot.",true);return}
    const box=$("#cpText");box.value=(box.value.trim()?box.value.trim()+"\n":"")+t;cpRead()}
  catch(e){cpSetStatus(e.message||"Couldn't read the screenshot.",true)}}
$("#mPaste").onclick=openPaste;
$("#cpReadBtn").onclick=cpRead;$("#cpGo").onclick=cpRegister;
$("#cpWeek").onchange=()=>{if(cpRes)cpRead()};
$("#cpText").addEventListener("paste",e=>{const f=[...(e.clipboardData?.files||[])].filter(x=>/^image\//.test(x.type));if(f.length){e.preventDefault();cpShots(f)}else setTimeout(cpRead,50)});
wireCam("#lblCpShot","#cpShot",f=>cpShots(f));
