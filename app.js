const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
function show(type){
  $$("#tabs button").forEach(b=>b.classList.toggle("on", b.textContent===type));
  $("#note").textContent = PLANS[type].note;
  $("#grid").innerHTML = PLANS[type].list.map((p,i)=>`<article class="glass card" style="--i:${i}"><h3>${p.name}</h3>
    <p class="price">₹${p.price}<small>${type==="Minecraft"?"":" /month"}</small></p>
    <ul>${p.specs.map(s=>`<li>${s}</li>`).join("")}</ul>
    <a class="btn join">Order ${p.name}</a></article>`).join("");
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
