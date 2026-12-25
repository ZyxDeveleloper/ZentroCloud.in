const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
async function api(url,body){
  const r=await fetch("/api/"+url, body&&{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const d=await r.json(); if(!r.ok) throw Error(d.error); return d;
}
const run=f=>f().catch(e=>$("#msg").textContent=e.message);
async function load(){
  const me=await api("me"); $("#login").hidden=true; $("#msg").textContent="Signed in as "+me.email;
  me.perms.forEach(p=>$("#"+p).hidden=false);
  $("#list").innerHTML=me.orders.map(o=>`<div class="glass box"><b>${esc(o.id)}: ${esc(o.type)} ${esc(o.plan)}, ₹${o.price}</b><span>Discord: ${esc(o.discord)} | UPI ref: ${esc(o.utr)}</span>
    <select data-id="${esc(o.id)}">${["Pending","Paid","Panel sent","Rejected"].map(s=>`<option ${s===o.status?"selected":""}>${s}</option>`).join("")}</select></div>`).join("")||"<p>No orders yet.</p>";
  document.querySelectorAll("select").forEach(s=>s.onchange=()=>run(()=>api("status",{id:s.dataset.id,status:s.value})));
  $("#people").innerHTML=me.admins.map(a=>`<div class="glass box"><span>${esc(a.email)}: ${esc(a.perms.join(", ")||"no access")}</span><button data-e="${esc(a.email)}">Remove</button></div>`).join("");
  document.querySelectorAll("[data-e]").forEach(b=>b.onclick=()=>run(async()=>{await api("remove",{email:b.dataset.e}); await load();}));
}
$("#login").onsubmit=e=>{e.preventDefault(); run(async()=>{await api("login",Object.fromEntries(new FormData(e.target))); await load();});};
$("#add").onsubmit=e=>{e.preventDefault(); run(async()=>{const f=new FormData(e.target); await api("admins",{email:f.get("email"),password:f.get("password"),perms:f.getAll("perms")}); e.target.reset(); await load();});};
$("#pay").onsubmit=e=>{e.preventDefault(); run(async()=>{
  const file=e.target.file.files[0]; let qr="";
  if(file) qr=await new Promise(ok=>{const r=new FileReader(); r.onload=()=>ok(r.result); r.readAsDataURL(file);});
  await api("pay",{upi:e.target.upi.value,qr}); $("#msg").textContent="Payment details saved.";
});};
load().catch(()=>{});
