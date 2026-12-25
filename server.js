const http=require("http"), fs=require("fs"), path=require("path"), crypto=require("crypto");
const PLANS=require("./pricing.js");
const EMAIL=(process.env.ADMIN_EMAIL||"admin@zentrocloud.in").toLowerCase(), PASS=process.env.ADMIN_PASSWORD||"";
const DOMAIN="@zentrocloud.in";
const company=e=>/^[a-z0-9._+-]+@zentrocloud\.in$/.test(e);
if(!process.env.DATABASE_URL||!company(EMAIL)){console.error("Set DATABASE_URL (from neon.tech). ADMIN_EMAIL must end with "+DOMAIN); process.exit(1);}
const {Pool}=require("pg");
const pool=new Pool({connectionString:process.env.DATABASE_URL});
pool.on("error",e=>console.error(e.message));
let db={admins:[],orders:[],pay:{upi:"",qr:""}}, queue=Promise.resolve();
// writes run one at a time so an older save can't overwrite a newer one
const save=()=>{const next=queue.then(()=>pool.query("UPDATE store SET data=$1 WHERE id=1",[JSON.stringify(db)])); queue=next.catch(()=>{}); return next;};
async function init(){
  await pool.query("CREATE TABLE IF NOT EXISTS store (id int PRIMARY KEY, data jsonb NOT NULL)");
  await pool.query("INSERT INTO store VALUES (1,$1) ON CONFLICT (id) DO NOTHING",[JSON.stringify(db)]);
  db=(await pool.query("SELECT data FROM store WHERE id=1")).rows[0].data;
}
const PERMS=["orders","payments","admins","settings"], sessions=new Map(), hits=new Map();
const hash=(p,salt)=>crypto.scryptSync(p,salt,32).toString("hex");
const same=(a,b)=>crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(),crypto.createHash("sha256").update(b).digest());
const limited=(key,max)=>{const now=Date.now(), a=(hits.get(key)||[]).filter(t=>now-t<6e5); a.push(now); hits.set(key,a); return a.length>max;};
function login(email,password){
  if(email===EMAIL) return !!PASS && same(password,PASS);
  const a=company(email)&&db.admins.find(x=>x.email===email); return !!a && same(hash(password,a.salt),a.hash);
}
function who(req){
  const s=sessions.get((req.headers.cookie||"").match(/sid=(\w+)/)?.[1]);
  if(!s||s.until<Date.now()) return null;
  if(s.email===EMAIL) return {email:EMAIL,perms:PERMS};
  return db.admins.find(a=>a.email===s.email)||null;
}
const files={"index.html":"text/html","style.css":"text/css","app.js":"text/javascript","pricing.js":"text/javascript","admin.html":"text/html","admin.js":"text/javascript","logo.webp":"image/webp","admin.css":"text/css"};
const server=http.createServer((req,res)=>{
  const url=req.url.split("?")[0];
  const send=(code,obj,head={})=>{res.writeHead(code,{"Content-Type":"application/json",...head}); res.end(JSON.stringify(obj));};
  if(!url.startsWith("/api/")){
    const name=url==="/admin"?"admin.html":url.slice(1)||"index.html";
    if(!Object.hasOwn(files,name)){res.writeHead(404); return res.end("Not found");}
    res.writeHead(200,{"Content-Type":files[name]}); return fs.createReadStream(path.join(__dirname,name)).pipe(res);
  }
  let raw="";
  req.on("data",c=>{raw+=c; if(raw.length>1e6) req.destroy();});
  req.on("end",async()=>{ try{
    const b=raw?JSON.parse(raw):{}, str=(v,n=80)=>String(v||"").trim().slice(0,n);
    const ip=String(req.headers["x-forwarded-for"]||req.socket.remoteAddress).split(",").pop().trim();
    const route=req.method+" "+url;
    if(route==="GET /api/site") return send(200,db.site||{xmas:true,hero:"",images:[]});
    if(route==="GET /api/pay") return send(200,db.pay);
    if(route==="POST /api/orders"){
      if(limited("o"+ip,5)) return send(429,{error:"Too many orders. Try again later."});
      const plan=PLANS[b.type]?.list.find(p=>p.name===b.plan);
      if(!plan||!str(b.discord)||!str(b.utr)) return send(400,{error:"Fill in your Discord username and UPI reference."});
      const o={id:"ZC-"+crypto.randomBytes(3).toString("hex").toUpperCase(),type:b.type,plan:plan.name,price:plan.price,discord:str(b.discord),utr:str(b.utr),status:"Pending",at:new Date().toISOString()};
      db.orders.unshift(o); await save(); return send(200,{id:o.id});
    }
    if(route==="POST /api/login"){
      if(limited("l"+ip,8)) return send(429,{error:"Too many tries. Wait 10 minutes."});
      const email=str(b.email).toLowerCase();
      if(!login(email,String(b.password||""))) return send(401,{error:"Wrong email or password."});
      const sid=crypto.randomBytes(24).toString("hex"); sessions.set(sid,{email,until:Date.now()+288e5});
      const secure=req.headers["x-forwarded-proto"]==="https"?"; Secure":"";
      return send(200,{},{"Set-Cookie":`sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure}`});
    }
    const me=who(req); if(!me) return send(401,{error:"Sign in first."});
    const can=p=>me.perms.includes(p), no=()=>send(403,{error:"You don't have access to that."});
    if(route==="GET /api/me") return send(200,{email:me.email,perms:me.perms,
      orders:can("orders")?db.orders:[], admins:can("admins")?db.admins.map(a=>({email:a.email,perms:a.perms})):[]});
    if(route==="POST /api/site"){
      if(!can("settings")) return no();
      const link=v=>{const u=str(v,500); return /^https:\/\/[^\s"'<>()\\]+$/.test(u)?u:"";};
      db.site={xmas:!!b.xmas,hero:link(b.hero),images:(Array.isArray(b.images)?b.images:[]).map(link).filter(Boolean).slice(0,6)};
      await save(); return send(200,db.site);
    }
    if(route==="POST /api/status"){
      if(!can("orders")) return no();
      const o=db.orders.find(x=>x.id===b.id);
      if(o&&["Pending","Paid","Panel sent","Rejected"].includes(b.status)){o.status=b.status; await save();}
      return send(200,{});
    }
    if(route==="POST /api/pay"){
      if(!can("payments")) return no();
      if(b.qr&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.qr)) return send(400,{error:"Use a PNG, JPG or WebP image."});
      db.pay={upi:str(b.upi),qr:b.qr||db.pay.qr}; await save(); return send(200,{});
    }
    if(route==="POST /api/admins"){
      if(!can("admins")) return no();
      const email=str(b.email).toLowerCase(), password=String(b.password||"");
      // nobody can grant access they do not have
      const perms=PERMS.filter(p=>b.perms?.includes(p)&&can(p));
      if(!company(email)||password.length<8||email===EMAIL||db.admins.some(a=>a.email===email)) return send(400,{error:"Use a new @zentrocloud.in email and a password of 8+ characters."});
      const salt=crypto.randomBytes(16).toString("hex");
      db.admins.push({email,perms,salt,hash:hash(password,salt)}); await save(); return send(200,{});
    }
    if(route==="POST /api/remove"){
      if(me.email!==EMAIL) return no();
      db.admins=db.admins.filter(a=>a.email!==b.email); await save(); return send(200,{});
    }
    send(404,{error:"Not found"});
  }catch(e){console.error(e); send(400,{error:"Request failed."});} });
});
init().then(()=>server.listen(process.env.PORT||3000)).catch(e=>{console.error("Database connection failed:",e.message); process.exit(1);});
