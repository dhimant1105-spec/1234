"use strict";
/* Super admin screens: companies, users, filed ECR report and audit log. The server enforces the rights. */
let companies=[], users=[], filedRows=[], auditRows=[];
pages.audit=1;
const attempt=async f=>{try{await f()}catch(e){toast(e.message)}};
const inr=v=>money(v);
const stamp=iso=>new Date(iso).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",hour12:true});
const tempPassword=()=>"Pf"+Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>"abcdefghjkmnpqrstuvwxyz23456789"[b%31]).join("")+"7";
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>$(b.dataset.close).close());

/* ---------- Companies ---------- */
let editCompany=null, logoData="";
function renderCompanies(){return attempt(async()=>{
  companies=await api("GET","/api/companies");
  $("companyRows").innerHTML=companies.map(c=>`<tr><td>${c.logo?`<img class="brand-logo" alt="" src="${esc(c.logo)}">`:""}</td><td><b>${esc(c.name)}</b></td><td>${esc(c.code)}</td><td>${c.users}</td><td>${c.active?'<span class="badge">Active</span>':'<span class="badge warn">Inactive</span>'}</td><td><button class="btn btn-primary btn-small" data-open="${c.id}">Open</button> <button class="btn btn-outline btn-small" data-change="${c.id}">Edit</button> <button class="btn ${c.active?"btn-danger":"btn-outline"} btn-small" data-toggle="${c.id}">${c.active?"De-activate":"Activate"}</button></td></tr>`).join("");
  $("companyEmpty").hidden=companies.length>0;
  const find=v=>companies.find(c=>c.id===Number(v));
  document.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>{company=find(b.dataset.open);fy=null;chooseYear()});
  document.querySelectorAll("[data-change]").forEach(b=>b.onclick=()=>openCompany(find(b.dataset.change)));
  document.querySelectorAll("[data-toggle]").forEach(b=>b.onclick=()=>attempt(async()=>{const c=find(b.dataset.toggle);if(c.active&&!confirm(`De-activate ${c.name}? Its users will be signed out and cannot log in.`))return;await api("PUT",`/api/companies/${c.id}`,{active:!c.active});await renderCompanies()}));
})}
function preview(){$("cPreview").hidden=!logoData;if(logoData)$("cPreview").src=logoData}
function openCompany(c){editCompany=c||null;$("companyForm").reset();$("companyTitle").textContent=c?"Edit company":"Add company";$("cName").value=c?.name||"";$("cCode").value=c?.code||"";logoData=c?.logo||"";preview();$("companyError").textContent="";$("companyDialog").showModal()}
$("addCompany").onclick=()=>openCompany();
$("cLogo").onchange=ev=>{const f=ev.target.files[0];if(!f)return;if(f.size>200*1024){$("companyError").textContent="Logo must be under 200 KB.";ev.target.value="";return}const reader=new FileReader();reader.onload=()=>{logoData=reader.result;preview()};reader.readAsDataURL(f)};
$("companyForm").onsubmit=async ev=>{ev.preventDefault();const body={name:$("cName").value,code:$("cCode").value,logo:logoData};
  try{await api(editCompany?"PUT":"POST",editCompany?`/api/companies/${editCompany.id}`:"/api/companies",body);$("companyDialog").close();toast("Company saved");renderCompanies()}catch(e){$("companyError").textContent=e.message}};

/* ---------- Users ---------- */
const options=(list,all)=>(all?`<option value="">${all}</option>`:"")+list.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join("");
function renderUsers(){return attempt(async()=>{
  [companies,users]=await Promise.all([api("GET","/api/companies"),api("GET","/api/users")]);
  const chosen=$("userCompany").value;$("userCompany").innerHTML=options(companies,"All companies");$("userCompany").value=companies.some(c=>String(c.id)===chosen)?chosen:"";
  const list=users.filter(u=>!$("userCompany").value||u.companyId===Number($("userCompany").value));
  $("userRows").innerHTML=list.map(u=>`<tr><td>${esc(u.company)}</td><td><b>${esc(u.username)}</b></td><td>${esc(u.name)}</td><td><select class="edit-select" data-role="${u.id}" aria-label="Rights of ${esc(u.username)}"><option value="view" ${u.role==="view"?"selected":""}>View only</option><option value="admin" ${u.role==="admin"?"selected":""}>Admin</option></select></td><td>${u.active?'<span class="badge">Active</span>':'<span class="badge warn">Inactive</span>'}</td><td><button class="btn btn-outline btn-small" data-reset="${u.id}">Reset password</button> <button class="btn ${u.active?"btn-danger":"btn-outline"} btn-small" data-active="${u.id}">${u.active?"De-activate":"Activate"}</button></td></tr>`).join("");
  $("userEmpty").hidden=list.length>0;$("userCount").textContent=`${list.length} user(s)`;
  const find=v=>users.find(u=>u.id===Number(v));
  document.querySelectorAll("[data-role]").forEach(s=>s.onchange=()=>attempt(async()=>{await api("PUT",`/api/users/${s.dataset.role}`,{role:s.value});toast("Rights updated")}));
  document.querySelectorAll("[data-active]").forEach(b=>b.onclick=()=>attempt(async()=>{const u=find(b.dataset.active);await api("PUT",`/api/users/${u.id}`,{active:!u.active});await renderUsers()}));
  document.querySelectorAll("[data-reset]").forEach(b=>b.onclick=()=>openReset(find(b.dataset.reset)));
})}
$("userCompany").onchange=renderUsers;
$("addUser").onclick=()=>{if(!companies.length){toast("Create a company first");return}$("userForm").reset();$("uCompany").innerHTML=options(companies);if($("userCompany").value)$("uCompany").value=$("userCompany").value;$("uPass").value=tempPassword();$("userError").textContent="";$("userDialog").showModal()};
$("userForm").onsubmit=async ev=>{ev.preventDefault();try{await api("POST","/api/users",{companyId:Number($("uCompany").value),role:$("uRole").value,name:$("uName").value,username:$("uUser").value,password:$("uPass").value});$("userDialog").close();toast("User created");renderUsers()}catch(e){$("userError").textContent=e.message}};
let resetting=null;
function openReset(u){resetting=u;$("resetWho").textContent=`${u.username} (${u.company}). The user is signed out and must change this password at next sign-in.`;$("rPass").value=tempPassword();$("resetError").textContent="";$("resetDialog").showModal()}
$("resetForm").onsubmit=async ev=>{ev.preventDefault();try{await api("POST",`/api/users/${resetting.id}/password`,{password:$("rPass").value});$("resetDialog").close();toast("Password reset")}catch(e){$("resetError").textContent=e.message}};

/* ---------- Filed ECR report ---------- */
const range=()=>`from=${$("filedFrom").value}&to=${$("filedTo").value}`;
function renderFiled(){return attempt(async()=>{
  if(!$("filedFrom").value){const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);$("filedFrom").value=$("filedTo").value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`}
  filedRows=[];$("filedRows").innerHTML="";
  filedRows=await api("GET",`/api/admin/filed?${range()}`);
  const done=filedRows.filter(r=>r.status==="Filed");
  $("filedCompanies").textContent=new Set(filedRows.map(r=>r.companyId)).size;$("filedCount").textContent=done.length;$("filedMembers").textContent=done.reduce((s,r)=>s+r.members,0).toLocaleString("en-IN");$("filedTotal").textContent=inr(done.reduce((s,r)=>s+r.total,0));
  $("filedRows").innerHTML=filedRows.map((r,i)=>`<tr><td><b>${esc(r.company)}</b>${r.active?"":' <span class="badge warn">Inactive</span>'}</td><td>${esc(r.code)}</td><td>${r.month}</td><td>${r.type}</td><td>${r.status==="Filed"?'<span class="badge">Filed</span>':esc(r.status)}</td><td>${r.members.toLocaleString("en-IN")}</td><td>${inr(r.total)}</td><td>${esc(r.trrn)}</td><td>${showDate(r.filingDate)}</td><td>${showDate(r.paymentDate)}</td><td>${r.status==="Filed"?`<button class="btn btn-outline btn-small" data-ecr="${i}">Download ECR</button>`:""}</td></tr>`).join("");
  $("filedEmpty").hidden=filedRows.length>0;
  document.querySelectorAll("[data-ecr]").forEach(b=>b.onclick=()=>attempt(async()=>{const r=filedRows[b.dataset.ecr],f=await api("GET",`/api/admin/filed/ecr?company=${r.companyId}&month=${r.month}&type=${r.type}`);download(f.filename,f.text)}));
})}
$("filedFrom").onchange=$("filedTo").onchange=renderFiled;
$("downloadFiled").onclick=()=>{if(!filedRows.length){toast("Nothing to download");return}downloadCSV(`Filed_ECR_status_${$("filedFrom").value}_${$("filedTo").value}.csv`,[["Company","Establishment Code","Company Status","Wage Month","Wage Type","Filing Status","Member Count","Total Remittance","TRRN","Filing Date","Payment Date","Challan Amount"],...filedRows.map(r=>[r.company,r.code,r.active?"Active":"Inactive",r.month,r.type,r.status,r.members,r.total,r.trrn,r.filingDate,r.paymentDate,r.challanAmount])])};
$("downloadMembers").onclick=()=>attempt(async()=>{const m=await api("GET",`/api/admin/filed/members?${range()}`);if(!m.length){toast("No filed ECRs in this period");return}downloadCSV(`Filed_members_${$("filedFrom").value}_${$("filedTo").value}.csv`,[["Company","Establishment Code","Wage Month","Wage Type","TRRN","Employee Code","Employee Name","UAN","SBU","Employee EPF","Employer EPF","EPS","Admin Charges","EDLI Charges","Total","Remarks"],...m.map(x=>[x.company,x.establishment,x.month,x.type,x.trrn,x.code,x.name,x.uan,x.sbu,x.employee,x.cpf,x.eps,x.admin,x.edli,x.total,x.remarks])])});

/* ---------- Audit log ---------- */
function auditQuery(){return new URLSearchParams({company:$("auditCompany").value,user:$("auditUser").value.trim(),from:$("auditFrom").value,to:$("auditTo").value}).toString()}
function drawAudit(){const shown=paginate(auditRows,"audit",drawAudit);
  $("auditRows").innerHTML=shown.map(x=>`<tr><td>${esc(stamp(x.at))}</td><td>${esc(x.company)}</td><td><b>${esc(x.username)}</b></td><td>${esc(x.action)}</td><td>${esc(x.detail)}</td><td>${esc(x.ip)}</td></tr>`).join("");$("auditEmpty").hidden=auditRows.length>0}
function renderAudit(){return attempt(async()=>{
  companies=await api("GET","/api/companies");const chosen=$("auditCompany").value;$("auditCompany").innerHTML=options(companies,"All companies");$("auditCompany").value=companies.some(c=>String(c.id)===chosen)?chosen:"";
  auditRows=await api("GET",`/api/audit?${auditQuery()}`);drawAudit()})}
["auditCompany","auditFrom","auditTo"].forEach(id=>$(id).onchange=()=>{pages.audit=1;renderAudit()});
$("auditUser").oninput=debounce(()=>{pages.audit=1;renderAudit()});
$("downloadAudit").onclick=()=>{if(!auditRows.length){toast("Nothing to download");return}downloadCSV("Audit_log.csv",[["Date and Time (IST)","Company","User","Role","Activity","Details","IP Address"],...auditRows.map(x=>[stamp(x.at),x.company,x.username,x.role,x.action,x.detail,x.ip])])};
