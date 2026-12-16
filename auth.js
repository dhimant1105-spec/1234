(()=>{"use strict";
const USERS="pf_users_v1",COMPANIES="pf_companies_v1",AUDIT="pf_audit_v1";
const read=k=>JSON.parse(localStorage.getItem(k)||"[]"),write=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
async function hash(salt,pw){return hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(salt+"|"+pw)))}
function audit(action,companyId,detail){const a=read(AUDIT);a.unshift({id:crypto.randomUUID(),at:new Date().toISOString(),username:sessionStorage.getItem("pf_username")||"system",role:sessionStorage.getItem("pf_role")||"System",companyId:companyId||"GLOBAL",action,detail});write(AUDIT,a.slice(0,10000))}
async function bootstrap(){let u=read(USERS);if(!u.some(x=>x.role==="Admin 1")){const salt=crypto.randomUUID();u.push({id:crypto.randomUUID(),username:"owner@pfdemo.local",salt,passwordHash:await hash(salt,"ChangeMe123!"),role:"Admin 1",companyIds:[],active:true,forceChange:true});write(USERS,u)}}
function msg(t){const e=document.getElementById("message");e.hidden=false;e.textContent=t}
if(document.getElementById("loginForm")){
 bootstrap().then(()=>{});
 document.getElementById("loginForm").addEventListener("submit",async e=>{e.preventDefault();await bootstrap();const username=document.getElementById("username").value.trim().toLowerCase(),pw=document.getElementById("password").value,u=read(USERS).find(x=>x.username.toLowerCase()===username&&x.active!==false);
 if(!u||await hash(u.salt,pw)!==u.passwordHash){msg("Invalid username or password, or the account is inactive.");return}
 if(u.forceChange){const next=prompt("Set a new password (minimum 10 characters):");if(!next||next.length<10){msg("A new password of at least 10 characters is required.");return}u.salt=crypto.randomUUID();u.passwordHash=await hash(u.salt,next);u.forceChange=false;const list=read(USERS);list[list.findIndex(x=>x.id===u.id)]=u;write(USERS,list)}
 sessionStorage.setItem("pf_username",u.username);sessionStorage.setItem("pf_role",u.role);audit("LOGIN",null,"Successful local sign-in");
 if(u.role==="Admin 1"){location.href="owner.html";return}
 const companies=read(COMPANIES).filter(c=>c.active&&u.companyIds.includes(c.id));
 if(!companies.length){msg("No active company is assigned to this account.");return}
 let c=companies[0];if(companies.length>1){const choice=prompt("Enter the number of your company:\n"+companies.map((x,i)=>`${i+1}. ${x.name}`).join("\n"),"1");if(choice===null)return;c=companies[Number(choice)-1];if(!c){msg("Invalid company selection.");return}}
 sessionStorage.setItem("pf_session",JSON.stringify({userId:u.id,username:u.username,role:u.role,companyId:c.id}));
 sessionStorage.setItem("pf_username",u.username);sessionStorage.setItem("pf_role",u.role);
 const fy=prompt("Select financial year (format YYYY-YY):",localStorage.getItem("pf_fy_"+c.id)||"2026-27");
 if(!fy||!/^\d{4}-\d{2}$/.test(fy)){msg("A financial year in YYYY-YY format is required.");return}
 localStorage.setItem("pf_fy_"+c.id,fy);audit("COMPANY_LOGIN",c.id,"Opened financial year "+fy);location.href="index.html";
 });
}
})();