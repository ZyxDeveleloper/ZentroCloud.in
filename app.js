const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
function show(type){
  $$("#tabs button").forEach(b=>b.classList.toggle("on", b.textContent===type));
  $("#note").textContent = PLANS[type].note;
  $("#grid").innerHTML = PLANS[type].list.map((p,i)=>`<article class="glass card ${i===2?"hot":""}" style="--i:${i}"><h3>${p.name}</h3>
    <p class="price">₹${p.price}<small>${type==="Minecraft"?"":" /month"}</small></p>
    <ul>${p.specs.map(s=>`<li>${s}</li>`).join("")}</ul>
    <button class="btn" data-buy="${p.name}">Buy on website</button><a class="btn join">Order on Discord</a></article>`).join("");
  links();
}
function links(){ $$(".join").forEach(a=>{ a.href = DISCORD || "#plans"; }); }
Object.keys(PLANS).forEach(t=>{ const b=document.createElement("button"); b.textContent=t; b.onclick=()=>show(t); $("#tabs").append(b); });
show("Minecraft");

// glow follows the pointer, cards tilt
addEventListener("pointermove", e=>{
  const c = e.target.closest(".card"); if(!c) return;
  const r=c.getBoundingClientRect(), x=(e.clientX-r.left)/r.width, y=(e.clientY-r.top)/r.height;
  c.style.setProperty("--x",x*100+"%"); c.style.setProperty("--y",y*100+"%");
  c.style.transform=`perspective(700px) rotateX(${(.5-y)*7}deg) rotateY(${(x-.5)*7}deg)`;
});
addEventListener("pointerout", e=>{ const c=e.target.closest(".card"); if(c && !c.contains(e.relatedTarget)) c.style.transform=""; });

// particles
const cv=$("#stars"), g=cv.getContext("2d");
const size=()=>{cv.width=innerWidth; cv.height=innerHeight}; size(); addEventListener("resize",size);
const dots=Array.from({length:70},()=>[Math.random(),Math.random(),Math.random()*2+.5]);
const still=matchMedia("(prefers-reduced-motion: reduce)").matches;
(function draw(){
  g.clearRect(0,0,cv.width,cv.height); g.fillStyle="#9fd8ff88";
  dots.forEach(d=>{ d[1]=(d[1]-d[2]*.0002+1)%1; g.beginPath(); g.arc(d[0]*cv.width,d[1]*cv.height,d[2],0,7); g.fill(); });
  if(!still) requestAnimationFrame(draw);
})();

// panel demo
let on=false, boot=[];
const log = t => { const l=$("#log"); l.textContent+="\n"+t; l.scrollTop=l.scrollHeight; };
function state(s){ $("#state").textContent=s; $("#dot").className=s; on = s==="Running"; if(!on){$("#cpu").textContent="0%"; $("#ram").textContent="0 GB";} }
function start(){
  if(on || boot.length) return;
  state("Starting"); log("Starting server...");
  boot=["Loading libraries...","Preparing world...",'Done! Type "help" for commands.'].map((t,i)=>setTimeout(()=>{ log(t); if(i===2){state("Running"); boot=[];} },800*(i+1)));
}
function stop(){ boot.forEach(clearTimeout); boot=[]; state("Offline"); log("Server stopped."); }
$$("[data-a]").forEach(b=>b.onclick=()=>({start, stop, restart:()=>{stop(); start();}})[b.dataset.a]());
$$("[data-v]").forEach(b=>b.onclick=()=>{ $$("[data-v]").forEach(x=>x.classList.toggle("on",x===b)); $("#console").hidden=b.dataset.v!=="console"; $("#files").hidden=b.dataset.v!=="files"; });
$("#cmd").onkeydown=e=>{
  if(e.key!=="Enter" || !e.target.value.trim()) return;
  const c=e.target.value.trim(); e.target.value=""; log("> "+c);
  if(!on) return log("Server is offline.");
  log(c==="help"?"Commands: help, list, say <message>": c==="list"?"There are 0 players online.": c.startsWith("say ")?"[Server] "+c.slice(4):"Unknown command.");
};
setInterval(()=>{ if(on){ $("#cpu").textContent=(8+Math.random()*20|0)+"%"; $("#ram").textContent=(1.8+Math.random()*.4).toFixed(1)+" GB"; } },1200);

// website checkout
let pick;
$("#grid").addEventListener("click",async e=>{
  const b=e.target.closest("[data-buy]"); if(!b) return;
  pick={type:$("#tabs .on").textContent, plan:b.dataset.buy};
  $("#what").textContent=pick.type+" "+pick.plan; $("#result").textContent="";
  $("#checkout").showModal();
  const p=await fetch("/api/pay").then(r=>r.json()).catch(()=>({}));
  $("#qr").hidden=!p.qr; if(p.qr) $("#qr").src=p.qr;
  $("#upi").textContent=p.upi?"UPI ID: "+p.upi:p.qr?"":"Website payment isn't set up yet. Please order on Discord.";
});
$("#order").onsubmit=async e=>{
  e.preventDefault();
  const r=await fetch("/api/orders",{method:"POST",body:JSON.stringify({...pick,...Object.fromEntries(new FormData(e.target))})});
  const d=await r.json();
  $("#result").textContent=r.ok?"Order "+d.id+" received. Staff will check the payment and message you on Discord.":d.error;
  if(r.ok) e.target.reset();
};

// menu and Christmas theme (on by default)
links();
$("#menu").onclick=()=>$("header nav").classList.toggle("open");
$$("header nav a").forEach(a=>a.addEventListener("click",()=>$("header nav").classList.remove("open")));
fetch("/api/site").then(r=>r.json()).then(s=>{
  document.body.classList.toggle("xmas",s.xmas);
  if(s.hero){ const h=$(".hero"); h.classList.add("photo"); h.style.backgroundImage=`linear-gradient(#050a1ab3,#050a1af2),url("${s.hero}")`; }
  s.images.forEach(u=>{ const i=new Image(); i.src=u; i.alt="Server screenshot"; $("#shots").append(i); });
  $("#gallery").hidden=!s.images.length;
});
for(let i=0;i<35;i++){ const f=document.createElement("i"); f.style.cssText=`left:${Math.random()*100}%;width:${2+Math.random()*3}px;aspect-ratio:1;animation-duration:${9+Math.random()*10}s;animation-delay:-${Math.random()*18}s`; $("#snow").append(f); }
