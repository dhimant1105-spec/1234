"use strict";
const $=id=>document.getElementById(id), LEGACY_KEY="pfEcrAutomation_v1", STORE="kv"; let DB_NAME="pfEcrAutomation";
const MAX_EMPLOYEES=50000, PAGE_SIZE=100, PREVIEW_LINES=200, SUPER_AGE=58, TYPES=["Regular","Arrears","Supplement"];
const defaults={mpfRate:12,epsRate:8.33,adminRate:0.5,edliRate:0.5,epsCeiling:15000,edliCeiling:15000};
const emptyDB=()=>({employees:[],wages:{},settings:{...defaults},filing:{},rejected:{},masterRejected:[]});
let db=emptyDB(), index=new Map(), selected=new Set(), idb=null;
const pages={employees:1,wages:1,ecr:1,reports:1};
const AUTH=()=>window.PF_AUTH, isSuperAdmin=()=>AUTH()?.user?.role==='superadmin', canEdit=()=>isSuperAdmin()||AUTH()?.user?.role==='admin';
function requireEdit(){if(!canEdit()){toast('View-only access: changes are disabled for this account.');return false}return true}
function applyFinancialYear(){const fy=AUTH()?.fy;if(!fy)return;const [start,end]=fy.split('-').map((v,i)=>i===0?Number(v):2000+Number(v));const min=`${start}-04`,max=`${end}-03`;['wageMonth','ecrMonth','reportMonth'].forEach(id=>{const el=$(id);el.min=min;el.max=max;if(el.value<min||el.value>max)el.value=min;});}


/* ---------- Storage (IndexedDB: large enough for 50,000 employees) ---------- */
function openIDB(){return new Promise((ok,fail)=>{const q=indexedDB.open(DB_NAME,1);q.onupgradeneeded=()=>q.result.createObjectStore(STORE);q.onsuccess=()=>ok(q.result);q.onerror=()=>fail(q.error)})}
function txDone(tx){return new Promise((ok,fail)=>{tx.oncomplete=()=>ok();tx.onerror=tx.onabort=()=>fail(tx.error)})}
function partsOf(d){const p=new Map([["employees",d.employees],["settings",d.settings],["filing",d.filing],["masterRejected",d.masterRejected]]);Object.entries(d.wages).forEach(([m,o])=>Object.entries(o).forEach(([t,a])=>p.set(`wages|${m}|${t}`,a)));Object.entries(d.rejected).forEach(([k,a])=>p.set(`rejected|${k}`,a));return p}
async function save(...names){try{const p=partsOf(db),tx=idb.transaction(STORE,"readwrite"),s=tx.objectStore(STORE);names.forEach(k=>s.put(p.get(k),k));await txDone(tx);return true}catch(e){toast("Could not save. Check free disk space and export a backup.");return false}}
async function saveAll(){try{const tx=idb.transaction(STORE,"readwrite"),s=tx.objectStore(STORE);s.clear();partsOf(db).forEach((v,k)=>s.put(v,k));await txDone(tx);return true}catch(e){toast("Could not save. Check free disk space.");return false}}
function normaliseDB(d){const out={...emptyDB(),...d};out.employees=(d.employees||[]).map(e=>({code:String(e.code),name:e.name||"",uan:e.uan||"",sbu:e.sbu||"",dob:e.dob||"",pension:!!e.pension,superannuated:!!e.superannuated}));out.settings={...defaults,...(d.settings||{})};out.wages=d.wages||{};Object.keys(out.wages).forEach(m=>{if(Array.isArray(out.wages[m]))out.wages[m]={Regular:out.wages[m]}});out.filing=d.filing||{};out.rejected=d.rejected||{};out.masterRejected=d.masterRejected||[];return out}
async function loadDB(){
  idb=await openIDB();
  const tx=idb.transaction(STORE,"readonly"),s=tx.objectStore(STORE),keys=s.getAllKeys(),vals=s.getAll();await txDone(tx);
  if(!keys.result.length){ // first run: bring across data saved by the previous version
    const old=localStorage.getItem(LEGACY_KEY);
    if(old){try{db=normaliseDB(JSON.parse(old));if(await saveAll())localStorage.removeItem(LEGACY_KEY)}catch(e){toast("Old data could not be migrated")}}
    return;
  }
  const d={wages:{},rejected:{}};
  keys.result.forEach((k,i)=>{const v=vals.result[i];if(k.startsWith("wages|")){const [,m,t]=k.split("|");(d.wages[m]=d.wages[m]||{})[t]=v}else if(k.startsWith("rejected|"))d.rejected[k.slice(9)]=v;else d[k]=v});
  db=normaliseDB(d);
}

/* ---------- Helpers ---------- */
function n(v){const x=Number(String(v??"").replace(/,/g,"").trim());return Number.isFinite(x)?x:0}
function r(v){return Math.round(v)}
function money(v){return "₹"+r(v).toLocaleString("en-IN")}
function norm(s){return String(s??"").trim().toLowerCase().replace(/[^\w]/g,"")}
function lc(s){return String(s??"").trim().toLowerCase()}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
let toastTimer;function toast(s){const t=$("toast");t.textContent=s;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),3800)}
function monthNow(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`}
function key(m,t){return `${m}|${t}`}
function rowsFor(m,t){return (db.wages[m]&&db.wages[m][t])||[]}
function filingFor(m,t){return db.filing[key(m,t)]||{status:"Draft",filingDate:"",paymentDate:"",trrn:"",challanAmount:""}}
function reindex(){index=new Map(db.employees.map(e=>[lc(e.code),e]))}
function empOf(code){return index.get(lc(code))}
function debounce(f){let t;return (...a)=>{clearTimeout(t);t=setTimeout(()=>f(...a),250)}}
function paginate(rows,name,render){const max=Math.max(1,Math.ceil(rows.length/PAGE_SIZE));pages[name]=Math.min(Math.max(1,pages[name]),max);const p=pages[name],el=$(name+"Pager");el.hidden=rows.length<=PAGE_SIZE;el.innerHTML=`<button class="btn btn-outline btn-small" data-p="${p-1}" ${p===1?"disabled":""}>← Previous</button><span class="muted">Page ${p} of ${max}</span><button class="btn btn-outline btn-small" data-p="${p+1}" ${p===max?"disabled":""}>Next →</button>`;el.querySelectorAll("button").forEach(b=>b.onclick=()=>{pages[name]=Number(b.dataset.p);render()});return rows.slice((p-1)*PAGE_SIZE,p*PAGE_SIZE)}

/* ---------- Date of birth and superannuation ---------- */
const MONTHS=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
/* Returns YYYY-MM-DD, "" when blank, or null when invalid. Day comes before month (Indian format). */
function parseDob(v){const s=String(v??"").trim();if(!s)return "";let y,m,d,x;
  if(x=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))[,y,m,d]=x;
  else if(x=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/))[,d,m,y]=x;
  else if(x=s.match(/^(\d{1,2})[\/.\- ]([A-Za-z]{3})[A-Za-z]*[\/.\- ](\d{4})$/)){[,d,,y]=x;m=MONTHS.indexOf(x[2].toLowerCase())+1}
  else return null;
  y=+y;m=+m;d=+d;const dt=new Date(Date.UTC(y,m-1,d));
  if(y<1900||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d||dt>new Date())return null;
  return `${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`}
function showDate(iso){return iso?iso.split("-").reverse().join("-"):""}
/* True when the 58th birthday falls on or before the last day of the wage month (i.e. before the ECR filing month). */
function reached58(dob,month){if(!dob||!month)return false;const [y,m,d]=dob.split("-").map(Number),[wy,wm]=month.split("-").map(Number);return Date.UTC(y+SUPER_AGE,m-1,d)<=Date.UTC(wy,wm,0)}
/* Pension stops only for employees ticked YES. A date of birth, when present, must also confirm age 58 for that month. */
function isSuper(e,month){return e.superannuated&&(!e.dob||reached58(e.dob,month))}
function remarkFor(e,month){return isSuper(e,month)?"Superannuated":""}

/* ---------- Calculation ---------- */
function getsPension(e,month){return e.pension&&!isSuper(e,month)}
function calcRegular(w,e,month){const s=db.settings,pens=getsPension(e,month),pf=r(w.pf),mpf=r(pf*s.mpfRate/100),epsW=pens?Math.min(pf,s.epsCeiling):0,eps=pens?r(epsW*s.epsRate/100):0,cpf=mpf-eps,employee=mpf+r(w.vpf),edliW=Math.min(pf,s.edliCeiling),admin=r(pf*s.adminRate/100),edli=r(edliW*s.edliRate/100);return {pf,mpf,epsW,eps,cpf,employee,edliW,admin,edli}}
function calcArrear(w,e,month){const s=db.settings,pens=getsPension(e,month),epf=r(w.arrearEpf),epsW=pens?Math.min(r(w.arrearEps),s.epsCeiling):0,edliW=Math.min(r(w.arrearEdli),s.edliCeiling),employee=r(epf*s.mpfRate/100),eps=pens?r(epsW*s.epsRate/100):0,cpf=employee-eps;return {epf,epsW,edliW,employee,eps,cpf,admin:r(epf*s.adminRate/100),edli:r(edliW*s.edliRate/100)}}
function itemsFor(m,t){const out=[];for(const w of rowsFor(m,t)){const e=empOf(w.code);if(e)out.push({w,e,type:t,c:t==="Arrears"?calcArrear(w,e,m):calcRegular(w,e,m),remarks:remarkFor(e,m)})}return out}
function totalOf(c){return c.employee+c.eps+c.cpf+c.admin+c.edli}
function lineFor({w,e,c},t){return t==="Arrears"?[e.uan,e.name,c.epf,c.epsW,c.edliW,c.employee,c.cpf,c.eps].join("#~#"):[e.uan,e.name,r(w.gross),c.pf,c.epsW,c.edliW,c.employee,c.eps,c.cpf,r(w.ncp),r(w.refund)].join("#~#")}
/* Superannuation checks run before an ECR is downloaded or marked Filed. */
function checksFor(m,t){const res={unmarked:[],early:[],noDob:[],missing:0};for(const w of rowsFor(m,t)){const e=empOf(w.code);if(!e){res.missing++;continue}if(!e.superannuated&&reached58(e.dob,m))res.unmarked.push(e);else if(e.superannuated&&e.dob&&!reached58(e.dob,m))res.early.push(e);if(!e.dob)res.noDob.push(e)}return res}

/* ---------- CSV ---------- */
function parseCSV(txt){const rows=[];let row=[],cell="",q=false;for(let i=0;i<txt.length;i++){const c=txt[i];if(c==='"'){if(q&&txt[i+1]==='"'){cell+='"';i++}else q=!q}else if(c===","&&!q){row.push(cell.trim());cell=""}else if((c==="\n"||c==="\r")&&!q){if(c==="\r"&&txt[i+1]==="\n")i++;row.push(cell.trim());if(row.some(x=>x!==""))rows.push(row);row=[];cell=""}else cell+=c}row.push(cell.trim());if(row.some(x=>x!==""))rows.push(row);if(!rows.length)return [];const h=rows.shift().map(norm);return rows.map(a=>Object.fromEntries(h.map((x,i)=>[x,a[i]??""])))}
function pick(o,...ks){for(const k of ks){const v=o[norm(k)];if(v!==undefined)return v}return undefined}
function csvCell(v){return '"'+String(v??"").replace(/"/g,'""')+'"'}
function toCSV(rows){return "﻿"+rows.map(a=>a.map(csvCell).join(",")).join("\r\n")+"\r\n"}
function download(name,content,type="text/plain;charset=utf-8"){const blob=new Blob([content],{type}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function downloadCSV(name,rows){download(name,toCSV(rows),"text/csv;charset=utf-8")}
const yes=v=>/^(yes|y|true|1)$/i.test(String(v).trim());
const yn=v=>v?"Yes":"No";

/* ---------- Navigation ---------- */
const TITLES={dashboard:"Dashboard",employees:"Employee Master",wages:"Monthly Wages",ecr:"ECR Generator",reports:"Reports",settings:"Configuration"};
let current="dashboard";
function go(page){current=page;document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===page));document.querySelectorAll(".nav").forEach(x=>x.classList.toggle("active",x.dataset.page===page));$("pageTitle").textContent=page==="adminConsole"?"Super Admin":TITLES[page];if(page==="adminConsole")renderAdminConsole();else refresh()}
function refresh(){({dashboard:renderDashboard,employees:renderEmployees,wages:renderWages,ecr:renderEcr,reports:renderReports,settings:loadSettings})[current]()}
document.querySelectorAll(".nav").forEach(b=>b.onclick=()=>go(b.dataset.page));
document.querySelectorAll("[data-goto]").forEach(b=>b.onclick=()=>go(b.dataset.goto));
// View-only company users may navigate and download, but cannot change records or configuration.
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const id=b.id||'';const edits=['addEmployee','bulkApply','bulkDelete','saveFiling','saveSettings','resetData','saveEmployee','markSuper'];const mutating=edits.includes(id)||b.hasAttribute('data-edit')||b.hasAttribute('data-delete')||b.id==='selectAllFiltered';if(mutating&&!requireEdit()){e.preventDefault();e.stopImmediatePropagation();}},true);
document.addEventListener('click',e=>{if(!canEdit()&&e.target.closest('label.file-btn')){e.preventDefault();toast('View-only access: uploads are disabled.')}},true);
document.addEventListener('change',e=>{if(!canEdit()&&e.target.matches('input[type=file]')){e.target.value='';toast('View-only access: uploads are disabled.');return}if(!canEdit()&&e.target.matches('#employeeSearch,#employeeFilter,#wageSearch'))return;if(!canEdit()&&e.target.closest('.page')&&e.target.matches('input,select,textarea')&&!['reportMonth','reportType','reportKind','ecrMonth','ecrType','wageMonth','wageType'].includes(e.target.id)){e.preventDefault();e.target.blur();toast('View-only access.');}},true);


/* ---------- Employee master ---------- */
const MASTER_HEAD=["employee_code","employee_name","uan","sbu","date_of_birth","pension_member","superannuation"];
const masterRow=e=>[e.code,e.name,e.uan,e.sbu,showDate(e.dob),yn(e.pension),yn(e.superannuated)];
$("downloadMasterTemplate").onclick=()=>downloadCSV("employee-master-template.csv",[MASTER_HEAD]);
$("exportMaster").onclick=()=>{if(!db.employees.length){toast("No employees to download");return}downloadCSV("employee-master.csv",[MASTER_HEAD,...db.employees.map(masterRow)])};
$("masterFile").onchange=async ev=>{const f=ev.target.files[0];if(!f)return;try{
  toast("Reading employee file…");
  const rows=parseCSV(await f.text()),list=db.employees.slice(),at=new Map(list.map((e,i)=>[lc(e.code),i])),uans=new Map(list.map(e=>[e.uan,lc(e.code)])),bad=[];let add=0,upd=0;
  for(const o of rows){
    const code=String(pick(o,"employee_code","emp_code","code")??"").trim();
    if(!code){bad.push({code:"(blank)",reason:"Employee code is missing"});continue}
    const i=at.get(lc(code)),old=i===undefined?null:list[i],errors=[];
    const emp=old?{...old}:{code,name:"",uan:"",sbu:"",dob:"",pension:false,superannuated:false};
    // Blank cells keep the existing value, so a bulk update only needs the columns being changed.
    const set=(field,v,conv=x=>x)=>{const s=String(v??"").trim();if(s!=="")emp[field]=conv(s)};
    set("name",pick(o,"employee_name","name"));
    set("uan",pick(o,"uan","uan_number"));
    set("sbu",pick(o,"sbu"));
    set("pension",pick(o,"pension_member","eps_member","pension"),yes);
    set("superannuated",pick(o,"superannuation","superannuated"),yes);
    const rawDob=String(pick(o,"date_of_birth","dob","birth_date")??"").trim();
    if(rawDob){const d=parseDob(rawDob);if(d===null)errors.push(`Invalid date of birth "${rawDob}" (use DD-MM-YYYY)`);else emp.dob=d}
    if(/e\+/i.test(emp.uan))errors.push("UAN is in scientific notation; format the column as Text/Number in Excel");
    else if(emp.uan&&uans.has(emp.uan)&&uans.get(emp.uan)!==lc(code))errors.push("UAN already belongs to another employee");
    if(!old&&list.length>=MAX_EMPLOYEES)errors.push(`Employee limit of ${MAX_EMPLOYEES.toLocaleString("en-IN")} reached`);
    if(errors.length){bad.push({code,reason:errors.join("; ")});continue}
    if(old){list[i]=emp;upd++;if(old.uan!==emp.uan)uans.delete(old.uan)}else{at.set(lc(code),list.length);list.push(emp);add++}
    if(emp.uan)uans.set(emp.uan,lc(code));
  }
  db.employees=list;db.masterRejected=bad;reindex();
  if(await save("employees","masterRejected")){renderEmployees();toast(`${add} added, ${upd} updated${bad.length?", "+bad.length+" rejected":""}`)}
 }catch(x){toast("Could not read employee CSV")}ev.target.value=""};
$("downloadMasterRejected").onclick=()=>downloadCSV("Excluded_employees.csv",[["Employee Code","Reason"],...db.masterRejected.map(x=>[x.code,x.reason])]);

function filteredEmployees(){const q=$("employeeSearch").value.trim().toLowerCase(),f=$("employeeFilter").value,m=$("wageMonth").value;return db.employees.filter(e=>{if(f==="super"&&!e.superannuated)return false;if(f==="due"&&!(reached58(e.dob,m)&&!e.superannuated))return false;if(f==="nodob"&&e.dob)return false;return !q||[e.code,e.name,e.uan,e.sbu].join(" ").toLowerCase().includes(q)})}
function renderEmployees(){
  const a=filteredEmployees(),shown=paginate(a,"employees",renderEmployees),m=$("wageMonth").value;
  $("employeeRows").innerHTML=shown.map(e=>`<tr><td><input type="checkbox" class="pick" data-code="${esc(e.code)}" ${selected.has(e.code)?"checked":""} aria-label="Select ${esc(e.code)}"></td><td><b>${esc(e.code)}</b></td><td>${esc(e.name)}</td><td>${esc(e.uan)}</td><td>${esc(e.sbu)}</td><td>${showDate(e.dob)||'<span class="muted">Not set</span>'}${reached58(e.dob,m)&&!e.superannuated?' <span class="badge warn">58+</span>':""}</td><td>${yn(e.pension)}</td><td>${e.superannuated?'<span class="badge">YES</span>':"NO"}</td><td><button class="btn btn-outline btn-small" data-edit="${esc(e.code)}">Edit</button> <button class="btn btn-outline btn-small" data-delete="${esc(e.code)}">Remove</button></td></tr>`).join("");
  $("employeeEmpty").hidden=a.length>0;$("employeeEmpty").textContent=db.employees.length?"No employees match this search or filter.":"No employees yet. Add one or upload a master CSV.";
  $("employeeCount").textContent=`${a.length!==db.employees.length?a.length.toLocaleString("en-IN")+" shown of ":""}${db.employees.length.toLocaleString("en-IN")} employees (limit ${MAX_EMPLOYEES.toLocaleString("en-IN")})`;
  $("masterRejectedPanel").hidden=!db.masterRejected.length;$("masterRejectedSummary").textContent=`${db.masterRejected.length} row(s) rejected in the last upload.`;
  document.querySelectorAll(".pick").forEach(c=>c.onchange=()=>{c.checked?selected.add(c.dataset.code):selected.delete(c.dataset.code);renderBulk(shown,a)});
  document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>openForm(empOf(b.dataset.edit)));
  document.querySelectorAll("[data-delete]").forEach(b=>b.onclick=()=>removeEmployees(new Set([b.dataset.delete]),"Remove this employee from the master?"));
  renderBulk(shown,a);
}
function renderBulk(shown,all){$("bulkBar").hidden=!selected.size;$("bulkCount").textContent=`${selected.size.toLocaleString("en-IN")} selected`;$("selectPage").checked=shown.length>0&&shown.every(e=>selected.has(e.code));$("selectPage").onchange=ev=>{shown.forEach(e=>ev.target.checked?selected.add(e.code):selected.delete(e.code));renderEmployees()};$("selectAllFiltered").textContent=`Select all ${all.length.toLocaleString("en-IN")}`;$("selectAllFiltered").onclick=()=>{all.forEach(e=>selected.add(e.code));renderEmployees()}}
async function removeEmployees(codes,message){if(!confirm(message))return;db.employees=db.employees.filter(e=>!codes.has(e.code));codes.forEach(c=>selected.delete(c));reindex();if(await save("employees")){renderEmployees();toast("Employee master updated")}}
$("clearSelection").onclick=()=>{selected.clear();renderEmployees()};
$("bulkDelete").onclick=()=>removeEmployees(new Set(selected),`Remove ${selected.size} selected employee(s)?`);
$("bulkApply").onclick=async()=>{const sbu=$("bulkSbu").value.trim(),p=$("bulkPension").value,s=$("bulkSuper").value;if(!sbu&&!p&&!s){toast("Choose at least one value to change");return}if(!confirm(`Update ${selected.size} selected employee(s)?`))return;db.employees.forEach(e=>{if(!selected.has(e.code))return;if(sbu)e.sbu=sbu;if(p)e.pension=p==="yes";if(s)e.superannuated=s==="yes"});if(await save("employees")){$("bulkSbu").value=$("bulkPension").value=$("bulkSuper").value="";selected.clear();renderEmployees();toast("Selected employees updated")}};

let editing=null;
function openForm(e){editing=e||null;$("formTitle").textContent=e?"Edit employee":"Add employee";$("fCode").value=e?.code||"";$("fCode").readOnly=!!e;$("fName").value=e?.name||"";$("fUan").value=e?.uan||"";$("fSbu").value=e?.sbu||"";$("fDob").value=e?.dob||"";$("fPension").value=e&&!e.pension?"no":"yes";$("fSuper").value=e?.superannuated?"yes":"no";$("formError").textContent="";ageHint();$("employeeDialog").showModal()}
function ageHint(){const d=$("fDob").value,m=$("wageMonth").value;$("ageHint").textContent=!d?"":reached58(d,m)?`Has completed ${SUPER_AGE} years by ${m}. Set Superannuation to YES.`:`Completes ${SUPER_AGE} years on ${showDate((Number(d.slice(0,4))+SUPER_AGE)+d.slice(4))}.`}
$("fDob").oninput=ageHint;
$("addEmployee").onclick=()=>openForm();
$("cancelForm").onclick=()=>$("employeeDialog").close();
$("employeeForm").onsubmit=async ev=>{ev.preventDefault();
  const emp={code:$("fCode").value.trim(),name:$("fName").value.trim(),uan:$("fUan").value.trim(),sbu:$("fSbu").value.trim(),dob:parseDob($("fDob").value),pension:$("fPension").value==="yes",superannuated:$("fSuper").value==="yes"};
  const fail=s=>$("formError").textContent=s;
  if(!emp.code||!emp.name)return fail("Employee code and name are required.");
  if(!/^\d{12}$/.test(emp.uan))return fail("UAN must be exactly 12 digits.");
  if(!emp.dob)return fail("Enter a valid date of birth.");
  if(db.employees.some(x=>x!==editing&&x.uan===emp.uan))return fail("This UAN already belongs to another employee.");
  if(editing)Object.assign(editing,emp);else{if(empOf(emp.code))return fail("Employee code already exists.");if(db.employees.length>=MAX_EMPLOYEES)return fail("Employee limit reached.");db.employees.push(emp);reindex()}
  if(await save("employees")){$("employeeDialog").close();renderEmployees();toast(editing?"Employee updated":"Employee added")}};
$("employeeSearch").oninput=debounce(()=>{pages.employees=1;renderEmployees()});
$("employeeFilter").onchange=()=>{pages.employees=1;renderEmployees()};

/* ---------- Monthly wages ---------- */
function selectedType(){return $("wageType").value}
function wageTemplate(){return selectedType()==="Arrears"?["employee_code","arrear_epf_wages","arrear_eps_wages","arrear_edli_wages"]:["employee_code","gross_wages","pf_wages","vpf","ncp_days","refund_advances"]}
$("downloadWageTemplate").onclick=()=>downloadCSV(`${selectedType().toLowerCase()}-wages-template.csv`,[wageTemplate()]);
$("wageType").onchange=()=>{pages.wages=1;renderWages()};
function validateRegular(o,emp){const gross=n(pick(o,"gross_wages","gross")),pf=n(pick(o,"pf_wages","epf_wages","pf")),vpf=n(pick(o,"vpf","voluntary_pf")),ncp=n(pick(o,"ncp_days","ncp")),refund=n(pick(o,"refund_advances","refund"));const errors=[];if(!emp)errors.push("Employee code not found in master");if(gross<0)errors.push("Gross wages cannot be negative");if(pf<0)errors.push("PF wages cannot be negative");if(vpf<0)errors.push("VPF cannot be negative");if(ncp<0)errors.push("NCP days cannot be negative");if(refund<0)errors.push("Refund of advances cannot be negative");if(gross<pf)errors.push("Gross wages must be greater than or equal to PF wages");return {errors,row:{code:emp?.code,gross,pf,vpf,ncp:r(ncp),refund:r(refund)}}}
function validateArrear(o,emp){const epf=n(pick(o,"arrear_epf_wages","arrear_epf","epf_wages")),eps=n(pick(o,"arrear_eps_wages","arrear_eps","eps_wages")),edli=n(pick(o,"arrear_edli_wages","arrear_edli","edli_wages"));const errors=[];if(!emp)errors.push("Employee code not found in master");if(epf<0||eps<0||edli<0)errors.push("Arrear wages cannot be negative");return {errors,row:{code:emp?.code,arrearEpf:epf,arrearEps:eps,arrearEdli:edli}}}
$("wageFile").onchange=async ev=>{const f=ev.target.files[0];if(!f)return;const m=$("wageMonth").value,t=selectedType();if(!m){toast("Select wage month first");ev.target.value="";return}try{
  toast("Reading wage file…");
  const good=[],bad=[],seen=new Set();
  for(const o of parseCSV(await f.text())){const code=String(pick(o,"employee_code","emp_code","code")??"").trim(),v=(t==="Arrears"?validateArrear:validateRegular)(o,empOf(code));
    if(seen.has(lc(code)))v.errors.push("Duplicate employee code in this file");
    if(!v.errors.length&&good.length>=MAX_EMPLOYEES)v.errors.push(`Limit of ${MAX_EMPLOYEES} rows per ECR reached`);
    if(v.errors.length)bad.push({code:code||"(blank)",reason:v.errors.join("; ")});else{good.push(v.row);seen.add(lc(code))}}
  (db.wages[m]=db.wages[m]||{})[t]=good;db.rejected[key(m,t)]=bad;pages.wages=1;
  if(await save(`wages|${m}|${t}`,`rejected|${key(m,t)}`)){renderWages();toast(`${good.length} imported, ${bad.length} excluded`)}
 }catch(x){toast("Could not read wage CSV")}ev.target.value=""};
function renderWages(){const m=$("wageMonth").value,t=selectedType(),q=$("wageSearch").value.trim().toLowerCase(),all=rowsFor(m,t),a=q?all.filter(w=>(w.code+" "+(empOf(w.code)?.name||"")).toLowerCase().includes(q)):all,shown=paginate(a,"wages",renderWages);
  $("uploadTypeTag").textContent=t+" wages";$("regularHelp").hidden=t==="Arrears";$("arrearsHelp").hidden=t!=="Arrears";
  $("wageHead").innerHTML=t==="Arrears"?"<tr><th>Employee code</th><th>Employee name</th><th>Arrear EPF wages</th><th>Arrear EPS wages</th><th>Arrear EDLI wages</th></tr>":"<tr><th>Employee code</th><th>Employee name</th><th>Gross wages</th><th>PF wages</th><th>VPF</th><th>NCP days</th><th>Refund advances</th></tr>";
  $("wageRows").innerHTML=shown.map(w=>{const start=`<tr><td><b>${esc(w.code)}</b></td><td>${esc(empOf(w.code)?.name)}</td>`;return start+(t==="Arrears"?`<td>${money(w.arrearEpf)}</td><td>${money(w.arrearEps)}</td><td>${money(w.arrearEdli)}</td></tr>`:`<td>${money(w.gross)}</td><td>${money(w.pf)}</td><td>${money(w.vpf)}</td><td>${w.ncp}</td><td>${money(w.refund)}</td></tr>`)}).join("");
  $("wageEmpty").hidden=a.length>0;$("wageCount").textContent=`${all.length.toLocaleString("en-IN")} records`;const bad=db.rejected[key(m,t)]||[];$("rejectedPanel").hidden=!bad.length;$("rejectedSummary").textContent=`${bad.length} row(s) excluded from import.`}
$("downloadRejected").onclick=()=>{const m=$("wageMonth").value,t=selectedType();downloadCSV(`Excluded_${t}_${m}.csv`,[["Employee Code","Reason"],...(db.rejected[key(m,t)]||[]).map(x=>[x.code,x.reason])])};
$("wageSearch").oninput=debounce(()=>{pages.wages=1;renderWages()});$("wageMonth").onchange=()=>{pages.wages=1;renderWages()};

/* ---------- ECR generator ---------- */
function names(list){return list.slice(0,5).map(e=>`${e.code} (${e.name})`).join(", ")+(list.length>5?` and ${list.length-5} more`:"")}
function renderChecks(m,t){const c=checksFor(m,t),box=$("ecrChecks"),out=[];
  if(c.unmarked.length)out.push(`<div class="alert block"><b>Action needed: ${c.unmarked.length} employee(s) have completed ${SUPER_AGE} years but Superannuation is NO.</b><p>${esc(names(c.unmarked))}</p><p>ECR download and Filed status are blocked until this is corrected.</p><button class="btn btn-primary btn-small" id="markSuper">Mark them Superannuated (YES)</button> <button class="btn btn-outline btn-small" id="listUnmarked">Download list</button></div>`);
  if(c.early.length)out.push(`<div class="alert"><b>${c.early.length} employee(s) are marked YES but were not yet ${SUPER_AGE} in this wage month.</b> Pension is calculated for them: ${esc(names(c.early))}</div>`);
  if(c.noDob.length)out.push(`<div class="alert"><b>${c.noDob.length} employee(s) have no date of birth,</b> so their age cannot be checked: ${esc(names(c.noDob))}</div>`);
  if(c.missing)out.push(`<div class="alert"><b>${c.missing} wage row(s) belong to employees no longer in the master</b> and are left out of the ECR.</div>`);
  box.innerHTML=out.join("");
  if(c.unmarked.length){$("markSuper").onclick=async()=>{if(!confirm(`Set Superannuation = YES for ${c.unmarked.length} employee(s)?`))return;c.unmarked.forEach(e=>e.superannuated=true);if(await save("employees")){renderEcr();toast("Marked as Superannuated")}};$("listUnmarked").onclick=()=>downloadCSV(`Superannuation_check_${t}_${m}.csv`,[MASTER_HEAD,...c.unmarked.map(masterRow)])}
  return !c.unmarked.length}
function renderEcr(){const m=$("ecrMonth").value,t=$("ecrType").value,items=itemsFor(m,t),f=filingFor(m,t),shown=paginate(items,"ecr",renderEcr),arr=t==="Arrears";
  renderChecks(m,t);
  $("ecrMonthLabel").textContent=m||"No month";$("filingStatusTag").textContent=f.status;$("ecrEmployees").textContent=items.length.toLocaleString("en-IN");
  $("ecrEmployee").textContent=money(items.reduce((a,x)=>a+x.c.employee,0));$("ecrEmployer").textContent=money(items.reduce((a,x)=>a+x.c.eps+x.c.cpf,0));$("ecrCharges").textContent=money(items.reduce((a,x)=>a+x.c.admin+x.c.edli,0));
  $("breakdownHint").textContent=arr?"Arrears contribution calculation, rounded per employee.":"Calculated values rounded to nearest whole rupee.";
  $("previewHint").textContent=(arr?"8-value arrears ECR, #~# delimited.":"Standard 11-field ECR, #~# delimited.")+(items.length>PREVIEW_LINES?` Showing first ${PREVIEW_LINES} of ${items.length.toLocaleString("en-IN")} lines; download for the full file.`:"");
  $("ecrHead").innerHTML="<tr><th>Code / Name</th>"+(arr?["Arrear EPF wages","Arrear EPS wages","Arrear EDLI wages","Employee share","Employer EPF share","EPS share"]:["PF wages","MPF","VPF","EPS wages","EPS","Employer EPF"]).map(h=>`<th>${h}</th>`).join("")+"<th>Admin</th><th>EDLI</th><th>Remarks</th></tr>";
  $("ecrRows").innerHTML=shown.map(({w,e,c,remarks})=>{const v=arr?[c.epf,c.epsW,c.edliW,c.employee,c.cpf,c.eps]:[c.pf,c.mpf,w.vpf,c.epsW,c.eps,c.cpf];return `<tr><td><b>${esc(e.code)}</b><br>${esc(e.name)}</td>${[...v,c.admin,c.edli].map(x=>`<td>${money(x)}</td>`).join("")}<td>${remarks?`<span class="badge">${remarks}</span>`:""}</td></tr>`}).join("");
  $("ecrEmpty").hidden=items.length>0;$("ecrPreview").textContent=items.slice(0,PREVIEW_LINES).map(x=>lineFor(x,t)).join("\n")||"No ECR rows to display.";
  $("filingStatus").value=f.status;$("filingDate").value=f.filingDate||"";$("paymentDate").value=f.paymentDate||"";$("trrn").value=f.trrn||"";$("challanAmount").value=f.challanAmount??"";$("filingMessage").textContent=f.status==="Filed"?"Filed details saved for this month and type.":"Draft is the default status."}
$("ecrMonth").onchange=$("ecrType").onchange=()=>{pages.ecr=1;renderEcr()};
$("filingStatus").onchange=()=>{$("filingMessage").textContent=$("filingStatus").value==="Filed"?"Enter filing date, payment date and TRRN before saving.":"Status will be saved as Draft."};
$("saveFiling").onclick=async()=>{const m=$("ecrMonth").value,t=$("ecrType").value,status=$("filingStatus").value,fd=$("filingDate").value,pd=$("paymentDate").value,trrn=$("trrn").value.trim(),amt=$("challanAmount").value;
  if(status==="Filed"&&(!fd||!pd||!trrn)){toast("For Filed status, enter filing date, payment date and TRRN");return}
  if(status==="Filed"&&checksFor(m,t).unmarked.length){toast("Fix the superannuation check before marking this ECR Filed");return}
  db.filing[key(m,t)]={status,filingDate:fd,paymentDate:pd,trrn,challanAmount:amt};if(await save("filing")){renderEcr();toast("Filing details saved")}};
function allowed(m,t){if(checksFor(m,t).unmarked.length){toast("Fix the superannuation check shown at the top of this page first");return false}return true}
function ecrText(){const m=$("ecrMonth").value,t=$("ecrType").value,items=itemsFor(m,t);if(!items.length){toast("No ECR rows for selected month and type");return null}return allowed(m,t)?items.map(x=>lineFor(x,t)).join("\r\n")+"\r\n":null}
$("downloadEcr").onclick=()=>{const s=ecrText();if(s)download(`ECR_${$("ecrType").value}_${$("ecrMonth").value}.txt`,s)};
$("copyEcr").onclick=async()=>{const s=ecrText();if(!s)return;try{await navigator.clipboard.writeText(s);toast("ECR copied")}catch(e){toast("Clipboard permission unavailable")}};

/* ---------- Reports ---------- */
function reportData(){const m=$("reportMonth").value,t=$("reportType").value,all=[];(t==="All"?TYPES:[t]).forEach(tp=>{const f=filingFor(m,tp);itemsFor(m,tp).forEach(x=>all.push({...x,f,empTotal:totalOf(x.c)}))});return all}
function returnSummary(a){const blank=()=>({codes:new Set(),sup:new Set(),employee:0,cpf:0,eps:0,admin:0,edli:0,total:0});
  const t=$("reportType").value,types=t==="All"?TYPES:[t],map=new Map(types.map(x=>[x,blank()])),all=blank();
  for(const x of a)for(const s of [map.get(x.type),all]){s.codes.add(x.e.code);if(x.remarks)s.sup.add(x.e.code);for(const k of ["employee","cpf","eps","admin","edli"])s[k]+=x.c[k];s.total+=x.empTotal}
  const rows=[...map.entries()];if(types.length>1)rows.push(["Combined",all]);
  return rows.map(([type,s])=>[type,s.codes.size,s.sup.size,s.employee,s.cpf,s.eps,s.admin,s.edli,s.total])}
const RETURN_HEAD=["Wage Type","Employee Count","Superannuated","Employee EPF","Employer EPF","EPS","Admin Charges","EDLI Charges","Total"];
function sbuSummary(a){const map=new Map();for(const x of a){const s=x.e.sbu||"(Unassigned)";if(!map.has(s))map.set(s,{codes:new Set(),total:0});const v=map.get(s);v.codes.add(x.e.code);v.total+=x.empTotal}return [...map].map(([s,v])=>[s,v.codes.size,v.total])}
/* Uses the entered challan amount; otherwise the sum of all employees in that month and type. */
function trrnSummary(a){const map=new Map();for(const x of a){if(x.f.status!=="Filed"||!x.f.trrn)continue;const k=x.f.trrn+"|"+x.type;if(!map.has(k))map.set(k,{trrn:x.f.trrn,type:x.type,date:x.f.paymentDate,amount:x.f.challanAmount,calc:0});map.get(k).calc+=x.empTotal}return [...map.values()].map(v=>[v.trrn,v.type,v.date,v.amount!==""?n(v.amount):v.calc])}
function renderReports(){const a=reportData(),sb=sbuSummary(a),tr=trrnSummary(a),shown=paginate(a,"reports",renderReports);
  $("returnRows").innerHTML=a.length?returnSummary(a).map(r=>`<tr class="${r[0]==="Combined"?"total":""}"><td><b>${r[0]}</b></td><td>${r[1].toLocaleString("en-IN")}</td><td>${r[2].toLocaleString("en-IN")}</td>${r.slice(3).map(v=>`<td>${money(v)}</td>`).join("")}</tr>`).join(""):"";$("returnEmpty").hidden=a.length>0;
  $("reportEmployees").textContent=new Set(a.map(x=>x.e.code)).size.toLocaleString("en-IN");$("reportEmployeeTotal").textContent=money(a.reduce((s,x)=>s+x.empTotal,0));$("reportSbus").textContent=sb.length;$("reportTrrnTotal").textContent=money(tr.reduce((s,x)=>s+x[3],0));
  $("reportEmployeeRows").innerHTML=shown.map(x=>`<tr><td><b>${esc(x.e.code)}</b><br>${esc(x.e.name)}</td><td>${esc(x.e.sbu)}</td><td>${x.type}</td>${[x.c.employee,x.c.eps,x.c.cpf,x.c.admin,x.c.edli].map(v=>`<td>${money(v)}</td>`).join("")}<td><b>${money(x.empTotal)}</b></td><td>${esc(x.f.trrn)}</td><td>${x.f.status}</td><td>${x.remarks}</td></tr>`).join("");$("reportEmployeeEmpty").hidden=a.length>0;
  $("reportSbuRows").innerHTML=sb.map(([s,c,v])=>`<tr><td>${esc(s)}</td><td>${c}</td><td><b>${money(v)}</b></td></tr>`).join("");$("reportSbuEmpty").hidden=sb.length>0;
  $("reportTrrnRows").innerHTML=tr.map(x=>`<tr><td>${esc(x[0])}</td><td>${x[1]}</td><td>${esc(showDate(x[2]))}</td><td><b>${money(x[3])}</b></td></tr>`).join("");$("reportTrrnEmpty").hidden=tr.length>0}
$("reportMonth").onchange=$("reportType").onchange=()=>{pages.reports=1;renderReports()};
const DETAIL_HEAD=["Wage Month","Wage Type","Employee Code","Employee Name","UAN","SBU","Date of Birth","Pension Member","Superannuation","Employee EPF","Employer EPF","EPS","Admin Charges","EDLI Charges","Employee Total Remittance","Filing Status","Filing Date","Payment Date","TRRN","Challan Amount","Remarks"];
const detailRow=(m,x)=>[m,x.type,x.e.code,x.e.name,x.e.uan,x.e.sbu,showDate(x.e.dob),yn(x.e.pension),yn(x.e.superannuated),x.c.employee,x.c.cpf,x.c.eps,x.c.admin,x.c.edli,x.empTotal,x.f.status,x.f.filingDate,x.f.paymentDate,x.f.trrn,x.f.challanAmount,x.remarks];
$("downloadReport").onclick=()=>{const m=$("reportMonth").value,t=$("reportType").value,kind=$("reportKind").value,a=reportData();if(!a.length){toast("No report data for selected filters");return}
  const rows={return:()=>[["Wage Month",...RETURN_HEAD],...returnSummary(a).map(r=>[m,...r])],
    employee:()=>[DETAIL_HEAD,...a.map(x=>detailRow(m,x))],
    sbu:()=>[["Wage Month","SBU","Employee Count","Total Remittance"],...sbuSummary(a).map(r=>[m,...r])],
    trrn:()=>[["Wage Month","TRRN","Wage Type","Payment Date","Challan Paid"],...trrnSummary(a).map(r=>[m,...r])],
    super:()=>[DETAIL_HEAD,...a.filter(x=>x.remarks).map(x=>detailRow(m,x))]}[kind]();
  if(rows.length===1){toast("No records for this report type");return}
  const label={return:"Return",employee:"Employee_wise",sbu:"SBU_wise",trrn:"TRRN_wise",super:"Superannuated"}[kind];downloadCSV(`${label}_Report_${t}_${m}.csv`,rows)};
$("downloadReportFromEcr").onclick=()=>{const m=$("ecrMonth").value,t=$("ecrType").value,f=filingFor(m,t),a=itemsFor(m,t).map(x=>({...x,f,empTotal:totalOf(x.c)}));if(!a.length){toast("No records to report");return}downloadCSV(`PF_Calculation_Report_${t}_${m}.csv`,[DETAIL_HEAD,...a.map(x=>detailRow(m,x))])};

/* ---------- Configuration, backup, dashboard ---------- */
function loadSettings(){Object.keys(defaults).forEach(k=>$(k).value=db.settings[k])}
$("saveSettings").onclick=async()=>{const s={};Object.keys(defaults).forEach(k=>s[k]=Math.max(0,n($(k).value)));db.settings=s;if(await save("settings"))toast("Configuration saved")};
$("resetData").onclick=async()=>{if(!confirm("Delete all local PF data, wages and filing details?"))return;db=emptyDB();selected.clear();reindex();localStorage.removeItem(LEGACY_KEY);if(await saveAll()){refresh();toast("Local data reset")}};
$("exportBackup").onclick=()=>download("PF_Automation_Backup.json",JSON.stringify(db),"application/json");
$("importBackup").onchange=async ev=>{const f=ev.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(!Array.isArray(d.employees)||!d.wages||!d.settings)throw Error("Invalid backup");if(d.employees.length>MAX_EMPLOYEES)throw Error("Too many employees");db=normaliseDB(d);selected.clear();reindex();if(await saveAll()){refresh();toast("Backup imported")}}catch(x){toast("Invalid backup file")}ev.target.value=""};
function renderDashboard(){const m=$("wageMonth").value,a=itemsFor(m,"Regular");$("statEmployees").textContent=db.employees.length.toLocaleString("en-IN");$("statWages").textContent=rowsFor(m,"Regular").length.toLocaleString("en-IN");$("statEmployeePF").textContent=money(a.reduce((s,x)=>s+x.c.employee,0));$("statEmployerPF").textContent=money(a.reduce((s,x)=>s+x.c.eps+x.c.cpf,0))}


/* ---------- Browser-only multi-company administration ---------- */
function meta(){return AUTH().meta}
function saveMeta(){AUTH().saveMeta()}
function renderAdminConsole(){if(!isSuperAdmin())return;const m=meta();$('companyRows').innerHTML=m.companies.map(c=>`<tr><td>${c.logo?`<img class="company-logo" src="${c.logo}">`:'—'}</td><td>${esc(c.name)}</td><td>${esc(c.code)}</td><td>${c.active?'Active':'Inactive'}</td><td><button class="btn btn-outline btn-small" data-open-company="${c.id}" ${!c.active?'disabled':''}>Open workspace</button> <button class="btn btn-outline btn-small" data-toggle-company="${c.id}">${c.active?'Deactivate':'Activate'}</button></td></tr>`).join('')||'<tr><td colspan="5">No companies created.</td></tr>';
 $('userCompany').innerHTML=m.companies.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');
 $('userRows').innerHTML='<table class="admin-table"><thead><tr><th>User</th><th>Company</th><th>Role</th><th>Status</th><th>Action</th></tr></thead><tbody>'+m.users.filter(u=>u.role!=='superadmin').map(u=>`<tr><td>${esc(u.username)}</td><td>${esc(m.companies.find(c=>c.id===u.companyId)?.name||'')}</td><td>${u.role==='admin'?'Admin':'View only'}</td><td>${u.active?'Active':'Inactive'}</td><td><button class="btn btn-outline btn-small" data-toggle-user="${esc(u.username)}">${u.active?'Deactivate':'Activate'}</button></td></tr>`).join('')+'</tbody></table>';
 $('auditRows').innerHTML=m.audit.slice(0,250).map(a=>`<tr><td>${esc(new Date(a.at).toLocaleString())}</td><td>${esc(a.user)}</td><td>${esc(a.company)}</td><td>${esc(a.action)}</td></tr>`).join('')||'<tr><td colspan="4">No activity recorded yet.</td></tr>';
}
$('companyForm').onsubmit=async e=>{e.preventDefault();if(!isSuperAdmin())return;const name=$('companyName').value.trim(),code=$('companyCode').value.trim().toUpperCase();if(!name||!code)return;if(meta().companies.some(c=>c.code.toLowerCase()===code.toLowerCase())){toast('Company code already exists');return}let logo='';const f=$('companyLogo').files[0];if(f){if(f.size>400000){toast('Logo must be under 400 KB');return}logo=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)})}const id='co_'+code.replace(/[^A-Z0-9_-]/g,'_')+'_'+Date.now().toString(36);meta().companies.push({id,name,code,active:true,logo});saveMeta();AUTH().audit(`Created company ${name}`);$('companyForm').reset();renderAdminConsole();toast('Company created')};
$('userForm').onsubmit=e=>{e.preventDefault();if(!isSuperAdmin())return;const username=$('newUsername').value.trim(),password=$('newPassword').value,companyId=$('userCompany').value,role=$('newRole').value;if(meta().users.some(u=>u.username.toLowerCase()===username.toLowerCase())){toast('Username already exists');return}meta().users.push({username,password,role,companyId,active:true});saveMeta();AUTH().audit(`Created ${role} user ${username}`,meta().companies.find(c=>c.id===companyId)?.name);$('userForm').reset();renderAdminConsole();toast('Company user created')};
document.addEventListener('click',async e=>{const open=e.target.closest('[data-open-company]');if(open){const id=open.dataset.openCompany;AUTH().setCompany(id);const c=meta().companies.find(x=>x.id===id);DB_NAME=id==='default'?'pfEcrAutomation':`pfEcrAutomation_${id}`;try{if(idb)idb.close();idb=null;db=emptyDB();await loadDB();reindex();applyFinancialYear();$('companyBadge').textContent=c.name;AUTH().audit(`Opened workspace: ${c.name}`,c.name);go('dashboard');toast('Company workspace opened')}catch(err){toast('Could not open company workspace')}}
const tog=e.target.closest('[data-toggle-company]');if(tog){const c=meta().companies.find(x=>x.id===tog.dataset.toggleCompany);if(c){c.active=!c.active;saveMeta();AUTH().audit(`${c.active?'Activated':'Deactivated'} company ${c.name}`,c.name);renderAdminConsole()}}
const tu=e.target.closest('[data-toggle-user]');if(tu){const u=meta().users.find(x=>x.username===tu.dataset.toggleUser);if(u){u.active=!u.active;saveMeta();AUTH().audit(`${u.active?'Activated':'Deactivated'} user ${u.username}`);renderAdminConsole()}}
});
$('downloadGlobalReport').onclick=async()=>{if(!isSuperAdmin())return;const month=$('globalReportMonth').value;if(!month){toast('Select a wage month');return}const all=[];for(const c of meta().companies){let name=c.id==='default'?'pfEcrAutomation':`pfEcrAutomation_${c.id}`;try{const req=indexedDB.open(name);const dbx=await new Promise((ok,no)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);req.onupgradeneeded=()=>req.result.createObjectStore('kv')});const tx=dbx.transaction('kv','readonly'),s=tx.objectStore('kv');const filingReq=s.get('filing'),empReq=s.get('employees'),w1=s.get(`wages|${month}|Regular`),w2=s.get(`wages|${month}|Arrears`),w3=s.get(`wages|${month}|Supplement`);const vals=await Promise.all([filingReq,empReq,w1,w2,w3].map(r=>new Promise(ok=>{r.onsuccess=()=>ok(r.result)})));await new Promise(ok=>{tx.oncomplete=ok});const filing=vals[0]||{},emps=vals[1]||[],wages=[vals[2]||[],vals[3]||[],vals[4]||[]];for(const [i,t] of ['Regular','Arrears','Supplement'].entries()){const f=filing[`${month}|${t}`]||{status:'Draft'};all.push([c.name,c.code,month,t,f.status||'Draft',f.trrn||'',wages[i].length,emps.length,f.filingDate||'',f.paymentDate||'',f.challanAmount||''])}dbx.close()}catch(err){all.push([c.name,c.code,month,'','','',0,0,'','',''])}}downloadCSV(`All_Company_Filing_Report_${month}.csv`,[['Company','Company Code','Wage Month','Wage Type','Filing Status','TRRN','Wage Records','Employee Master Count','Filing Date','Payment Date','Challan Amount'],...all]);AUTH().audit(`Downloaded all-company filing report for ${month}`)};
$('downloadAudit').onclick=()=>downloadCSV('PF_Audit_Log.csv',[['Date/time','User','Company','Activity'],...meta().audit.map(a=>[a.at,a.user,a.company,a.action])]);

(async function start(){
  ["wageMonth","ecrMonth","reportMonth"].forEach(id=>$(id).value=monthNow());
  try{
    const au=AUTH()?.user;if(!au){toast('Please sign in');return;}
    const co=AUTH().activeCompany;
    if(au.role==='superadmin'&&!co){DB_NAME='pfEcrAutomation';}else if(co){DB_NAME=co.id==='default'?'pfEcrAutomation':`pfEcrAutomation_${co.id}`;}
    await loadDB();
  }catch(e){toast("This browser is blocking local storage. Use a normal (non-private) window.");return}
  reindex();applyFinancialYear();if(AUTH()?.user?.role==='superadmin'){go("adminConsole");renderAdminConsole()}else{refresh()}document.body.dataset.ready="1";
  if(!canEdit())document.querySelectorAll('#addEmployee,#bulkApply,#bulkDelete,#saveFiling,#saveSettings,#resetData,#masterFile,#wageFile,#importBackup,#selectAllFiltered,#markSuper').forEach(x=>{x.disabled=true;x.title='View-only access'});
  // Record high-level activities in the local audit history.
  document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!b.id||['logoutBtn','downloadAudit'].includes(b.id))return;AUTH()?.audit(`Clicked ${b.textContent.trim()||b.id}`)});
  navigator.storage?.persist?.().catch(()=>{});
})();
