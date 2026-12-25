const $ = s => document.querySelector(s);
const esc = s => String(s || "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
let allOrders = [];

async function api(url, body) {
  const r = await fetch("/api/" + url, body ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  } : undefined);
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Request failed");
  return d;
}

const run = f => f().catch(e => $("#msg").textContent = e.message);

function renderOrders() {
  const q = ($("#search").value || "").toLowerCase().trim();
  const rows = allOrders.filter(o =>
    !q || [o.id, o.discord, o.userEmail, o.plan, o.type, o.utr].some(v => String(v || "").toLowerCase().includes(q))
  );
  $("#list").innerHTML = rows.length ? rows.map(o => `
    <div class="card box">
      <b>${esc(o.id)} — ${esc(o.type)} ${esc(o.plan)} ${o.price ? "(₹" + o.price + ")" : "(Custom)"}</b>
      <span class="muted">Account: ${esc(o.userEmail || "-")} | Discord: ${esc(o.discord)} | Ref: ${esc(o.utr)}</span>
      ${o.notes ? `<span class="muted">Notes: ${esc(o.notes)}</span>` : ""}
      <select data-id="${esc(o.id)}">
        ${["Pending", "Paid", "Panel sent", "Rejected"].map(s => `<option ${s === o.status ? "selected" : ""}>${s}</option>`).join("")}
      </select>
    </div>`).join("") : `<p class="muted">No matching orders found.</p>`;

  document.querySelectorAll("#list select").forEach(s => {
    s.onchange = () => run(async () => {
      await api("status", { id: s.dataset.id, status: s.value });
      $("#msg").textContent = `Updated ${s.dataset.id} to ${s.value}.`;
    });
  });
}

async function load() {
  const me = await api("me");
  if (!me.isAdmin) {
    $("#msg").textContent = "This account does not have admin access.";
    $("#loginWrap").hidden = false;
    $("#dash").hidden = true;
    $("#logoutBtn").hidden = false;
    return;
  }
  $("#loginWrap").hidden = true;
  $("#dash").hidden = false;
  $("#logoutBtn").hidden = false;
  $("#msg").textContent = `Signed in as ${me.email}`;

  allOrders = me.orders || [];
  $("#stOrders").textContent = allOrders.length;
  $("#stPending").textContent = allOrders.filter(o => o.status === "Pending").length;
  $("#stUsers").textContent = me.usersCount || 0;

  const names = { orders: "Orders", payments: "Payments", admins: "Admins", settings: "Settings" };
  const open = p => {
    Object.keys(names).forEach(k => $("#" + k).hidden = k !== p);
    document.querySelectorAll("#side button").forEach(b => b.classList.toggle("on", b.dataset.p === p));
  };
  const current = $("#side .on")?.dataset.p || me.perms[0];
  $("#side").innerHTML = me.perms.map(p => `<button type="button" data-p="${p}">${names[p]}</button>`).join("");
  document.querySelectorAll("#side button").forEach(b => b.onclick = () => open(b.dataset.p));
  if (current) open(current);

  if (me.perms.includes("settings")) {
    const s = await api("site"), f = $("#site");
    f.xmas.checked = Boolean(s.xmas);
    f.hero.value = s.hero || "";
    f.images.value = (s.images || []).join("\n");
  }
  renderOrders();

  $("#people").innerHTML = (me.admins || []).map(a => `
    <div class="card box">
      <span>${esc(a.email)} — ${esc((a.perms || []).join(", ") || "no permissions")}</span>
      <button type="button" data-e="${esc(a.email)}" class="ghost">Remove</button>
    </div>`).join("");

  document.querySelectorAll("[data-e]").forEach(b => {
    b.onclick = () => run(async () => { await api("remove", { email: b.dataset.e }); await load(); });
  });
}

$("#search").oninput = renderOrders;
$("#logoutBtn").onclick = () => run(async () => { await api("logout", {}); location.reload(); });
$("#login").onsubmit = e => { e.preventDefault(); run(async () => { await api("login", Object.fromEntries(new FormData(e.target))); await load(); }); };
$("#add").onsubmit = e => { e.preventDefault(); run(async () => {
  const f = new FormData(e.target);
  await api("admins", { email: f.get("email"), password: f.get("password"), perms: f.getAll("perms") });
  e.target.reset();
  await load();
}); };
$("#pay").onsubmit = e => { e.preventDefault(); run(async () => {
  const file = e.target.file.files[0];
  let qr = "";
  if (file) qr = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(file); });
  await api("pay", { upi: e.target.upi.value, qr });
  $("#msg").textContent = "Payment details saved.";
}); };
$("#site").onsubmit = e => { e.preventDefault(); run(async () => {
  const f = e.target;
  await api("site", { xmas: f.xmas.checked, hero: f.hero.value, images: f.images.value.split("\n") });
  await load();
  $("#msg").textContent = "Settings saved.";
}); };

load().catch(() => {});
