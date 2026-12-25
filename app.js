const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
let currentUser = null;
let authMode = "login";
let pick = null;

function openModal(dialogEl) {
  if (!dialogEl) return;
  if (typeof dialogEl.showModal === "function") {
    if (!dialogEl.open) dialogEl.showModal();
  } else {
    dialogEl.setAttribute("open", "");
  }
}

function closeModal(dialogEl) {
  if (!dialogEl) return;
  if (typeof dialogEl.close === "function") {
    if (dialogEl.open) dialogEl.close();
  } else {
    dialogEl.removeAttribute("open");
  }
}

document.addEventListener("click", e => {
  const closeBtn = e.target.closest("[data-close-dialog]");
  if (closeBtn) closeModal($("#" + closeBtn.dataset.closeDialog));
});

function renderAuthState() {
  const authBtn = $("#authBtn");
  const adminLink = $("#adminLink");
  const myOrdersBtn = $("#myOrdersBtn");
  if (currentUser) {
    authBtn.textContent = "Sign out";
    authBtn.classList.remove("main");
    myOrdersBtn.hidden = false;
    adminLink.hidden = !currentUser.isAdmin;
  } else {
    authBtn.textContent = "Sign in";
    authBtn.classList.add("main");
    myOrdersBtn.hidden = true;
    adminLink.hidden = true;
  }
}

async function fetchMe() {
  try {
    const r = await fetch("/api/me");
    if (!r.ok) { currentUser = null; renderAuthState(); return null; }
    currentUser = await r.json();
    renderAuthState();
    return currentUser;
  } catch {
    currentUser = null;
    renderAuthState();
    return null;
  }
}

function openAuth(mode = "login", message = "") {
  authMode = mode;
  $("#tabLogin").classList.toggle("on", mode === "login");
  $("#tabSignup").classList.toggle("on", mode === "signup");
  $("#authName").hidden = mode !== "signup";
  $("#authName").required = mode === "signup";
  $("#authTitle").textContent = mode === "login" ? "Sign in to Zentrocloud" : "Create Account";
  $("#authSubmit").textContent = mode === "login" ? "Sign in" : "Create account";
  $("#authMsg").textContent = message;
  openModal($("#authDialog"));
}

$("#tabLogin").onclick = () => openAuth("login");
$("#tabSignup").onclick = () => openAuth("signup");

$("#authBtn").onclick = async () => {
  if (currentUser) {
    await fetch("/api/logout", { method: "POST" });
    currentUser = null;
    renderAuthState();
  } else {
    openAuth("login");
  }
};

$("#authForm").onsubmit = async e => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target));
  const url = authMode === "login" ? "/api/login" : "/api/signup";
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const d = await r.json();
  if (!r.ok) { $("#authMsg").textContent = d.error || "Authentication failed."; return; }
  await fetchMe();
  closeModal($("#authDialog"));
  e.target.reset();
};

$("#myOrdersBtn").onclick = async () => {
  const me = await fetchMe();
  if (!me) return openAuth("login");
  const list = $("#myOrdersList");
  list.innerHTML = (me.myOrders || []).length
    ? me.myOrders.map(o => `<div class="order-item"><b>${o.id} — ${o.type} (${o.plan})</b><br>Status: ${o.status} | Price: ${o.price ? "₹" + o.price : "Custom"}</div>`).join("")
    : `<p class="muted">No orders yet.</p>`;
  openModal($("#ordersDialog"));
};

function show(type) {
  $$("#tabs button").forEach(b => b.classList.toggle("on", b.textContent === type));
  $("#note").textContent = PLANS[type].note;
  $("#grid").innerHTML = PLANS[type].list.map((p, i) => `
    <article class="glass card tilt ${i === 2 ? "hot" : ""}">
      <h3>${p.name}</h3>
      <p class="price">₹${p.price}<small> /month</small></p>
      <ul>${p.specs.map(s => `<li>${s}</li>`).join("")}</ul>
      <button type="button" class="btn" data-buy="${p.name}">Buy on website</button>
      <a class="btn join">Order on Discord</a>
    </article>`).join("");
  links();
}

function links() { $$(".join").forEach(a => { a.href = DISCORD || "#plans"; }); }
Object.keys(PLANS).forEach(t => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = t;
  b.onclick = () => show(t);
  $("#tabs").append(b);
});
show("Minecraft");

// Pointer glow & subtle 3D tilt on cards
addEventListener("pointermove", e => {
  const c = e.target.closest(".tilt");
  if (!c) return;
  const r = c.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width;
  const y = (e.clientY - r.top) / r.height;
  c.style.setProperty("--x", (x * 100) + "%");
  c.style.setProperty("--y", (y * 100) + "%");
  c.style.transform = `perspective(760px) rotateX(${(0.5 - y) * 5}deg) rotateY(${(x - 0.5) * 5}deg) translateY(-2px)`;
});
addEventListener("pointerout", e => {
  const c = e.target.closest(".tilt");
  if (c && !c.contains(e.relatedTarget)) c.style.transform = "";
});

// Subtle background starfield particles
const cv = $("#particles"), ctx = cv.getContext("2d");
const resizeCv = () => { cv.width = innerWidth; cv.height = innerHeight; };
resizeCv();
addEventListener("resize", resizeCv);
const stars = Array.from({ length: 48 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: 0.7 + Math.random() * 1.4,
  v: 0.00012 + Math.random() * 0.00022
}));
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
(function loop() {
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "rgba(148, 214, 255, 0.35)";
  for (const s of stars) {
    s.y = (s.y - s.v + 1) % 1;
    ctx.beginPath();
    ctx.arc(s.x * cv.width, s.y * cv.height, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!reduceMotion) requestAnimationFrame(loop);
})();

async function openCheckout(type, plan, isCustom = false) {
  if (!currentUser) {
    return openAuth("login", "Sign in or sign up to continue.");
  }
  pick = { type, plan };
  $("#what").textContent = isCustom ? "Custom Request" : `${type} ${plan}`;
  $("#result").textContent = "";
  $("#utrInput").required = !isCustom;
  $("#utrInput").hidden = isCustom;
  openModal($("#checkout"));
  if (isCustom) {
    $("#qr").hidden = true;
    $("#upi").textContent = "Share your desired specs or setup details below.";
    return;
  }
  const p = await fetch("/api/pay").then(r => r.json()).catch(() => ({}));
  $("#qr").hidden = !p.qr;
  if (p.qr) $("#qr").src = p.qr;
  $("#upi").textContent = p.upi ? "UPI ID: " + p.upi : (p.qr ? "" : "Website payment isn't set up yet. Please order on Discord.");
}

$("#grid").addEventListener("click", e => {
  const b = e.target.closest("[data-buy]");
  if (!b) return;
  openCheckout($("#tabs .on")?.textContent || "Minecraft", b.dataset.buy, false);
});

$("#customReqBtn").onclick = () => openCheckout("Custom Request", "Custom Plan", true);

$("#order").onsubmit = async e => {
  e.preventDefault();
  if (!currentUser) return openAuth("login", "Sign in required.");
  const r = await fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...pick, ...Object.fromEntries(new FormData(e.target)) })
  });
  const d = await r.json();
  $("#result").textContent = r.ok ? `Submitted (${d.id}). Check My Orders anytime.` : (d.error || "Failed to submit.");
  if (r.ok) e.target.reset();
};

// Panel demo
let on = false, boot = [];
const log = t => { const l = $("#log"); l.textContent += "
" + t; l.scrollTop = l.scrollHeight; };
function state(s) {
  $("#state").textContent = s;
  $("#dot").className = s;
  on = s === "Running";
  if (!on) { $("#cpu").textContent = "0%"; $("#ram").textContent = "0 GB"; }
}
function start() {
  if (on || boot.length) return;
  state("Starting");
  log("Starting server...");
  boot = ["Loading libraries...", "Preparing world...", 'Done! Type "help" for commands.'].map((t, i) =>
    setTimeout(() => { log(t); if (i === 2) { state("Running"); boot = []; } }, 700 * (i + 1))
  );
}
function stop() { boot.forEach(clearTimeout); boot = []; state("Offline"); log("Server stopped."); }
$$("[data-a]").forEach(b => b.onclick = () => ({ start, stop, restart: () => { stop(); start(); } })[b.dataset.a]());
$$("[data-v]").forEach(b => b.onclick = () => {
  $$("[data-v]").forEach(x => x.classList.toggle("on", x === b));
  $("#console").hidden = b.dataset.v !== "console";
  $("#files").hidden = b.dataset.v !== "files";
});
$("#cmd").onkeydown = e => {
  if (e.key !== "Enter" || !e.target.value.trim()) return;
  const c = e.target.value.trim(); e.target.value = ""; log("> " + c);
  if (!on) return log("Server is offline.");
  log(c === "help" ? "Commands: help, list, say <message>" : c === "list" ? "0 players online." : c.startsWith("say ") ? "[Server] " + c.slice(4) : "Unknown command.");
};
setInterval(() => {
  if (on) {
    $("#cpu").textContent = (8 + (Math.random() * 18 | 0)) + "%";
    $("#ram").textContent = (1.6 + Math.random() * 0.5).toFixed(1) + " GB";
  }
}, 1300);

// Mobile nav & site settings + subtle snowfall (auto-expires Dec 27)
$("#menu").onclick = () => $("header nav").classList.toggle("open");
$$("header nav a").forEach(a => a.addEventListener("click", () => $("header nav").classList.remove("open")));

fetch("/api/site").then(r => r.json()).then(s => {
  document.body.classList.toggle("xmas", Boolean(s.xmasActive));
  if (s.hero) {
    const h = $(".hero");
    h.classList.add("photo");
    h.style.backgroundImage = `linear-gradient(rgba(4,8,20,0.72),rgba(4,8,20,0.9)),url("${s.hero}")`;
  }
  (s.images || []).forEach(u => {
    const i = new Image();
    i.src = u;
    i.alt = "Server screenshot";
    $("#shots").append(i);
  });
  $("#gallery").hidden = !(s.images && s.images.length);
}).catch(() => {});

for (let i = 0; i < 18; i++) {
  const f = document.createElement("i");
  f.style.cssText = `left:${Math.random() * 100}%;width:${1.5 + Math.random() * 2}px;aspect-ratio:1;animation-duration:${12 + Math.random() * 12}s;animation-delay:-${Math.random() * 20}s`;
  $("#snow").append(f);
}

links();
fetchMe();
