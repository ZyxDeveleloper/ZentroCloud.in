const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
async function api(url,body){
  const r=await fetch("/api/"+url, body&&{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const d=await r.json(); if(!r.ok) throw Error(d.error); return d;
}
const run=f=>f().catch(e=>$("#msg").textContent=e.message);
async function load(){
  const me=await api("me"); $("#login").hidden=true; $("#msg").textContent="Signed in as "+me.email;
  $("#side").hidden=false;
  const names={orders:"Orders",payments:"Payments",admins:"Admins",settings:"Settings"};
  const open=p=>{ Object.keys(names).forEach(k=>$("#"+k).hidden=k!==p); document.querySelectorAll("#side button").forEach(b=>b.classList.toggle("on",b.dataset.p===p)); };
  const current=$("#side .on")?.dataset.p||me.perms[0];
  $("#side").innerHTML=me.perms.map(p=>`<button data-p="${p}">${names[p]}</button>`).join("");
  document.querySelectorAll("#side button").forEach(b=>b.onclick=()=>open(b.dataset.p));
  if(current) open(current);
  if(me.perms.includes("settings")){ const s=await api("site"), f=$("#site"); f.xmas.checked=s.xmas; f.hero.value=s.hero; f.images.value=s.images.join("\n"); }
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
$("#site").onsubmit=e=>{e.preventDefault(); run(async()=>{const f=e.target; await api("site",{xmas:f.xmas.checked,hero:f.hero.value,images:f.images.value.split("\n")}); await load(); $("#msg").textContent="Settings saved. Only https links are kept.";});};
load().catch(()=>{});
