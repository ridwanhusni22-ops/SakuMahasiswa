"use strict";
// ===== Konfigurasi & helper =====
const CFG = window.SAKU_CONFIG || {};
const LIVE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase);
const sb = LIVE ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey) : null;
const CATS = ["Makanan", "Transportasi", "Pendidikan", "Hiburan", "Kesehatan", "Belanja", "Lainnya"];
const AI_QS = ["Kategori apa yang paling banyak menghabiskan uang saya?", "Bagaimana cara menghemat uang bulanan?", "Berapa sebaiknya saya sisihkan untuk tabungan?", "Bagaimana kondisi anggaran saya?"];

const $ = id => document.getElementById(id);
const rp = n => "Rp" + Math.round(n).toLocaleString("id-ID");
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
const sum = a => a.reduce((s, t) => s + t.amount, 0);
const ok = async p => { const { data, error } = await p; if (error) throw error; return data; };
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); toast(e.message || "Terjadi kesalahan"); } };
function toast(m) { const t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200); }

let S = { user: null, profile: { name: "Demo", xp: 120, streak_count: 4, streak_last: iso(-1), freeze: 1 }, tx: [], budgets: {}, goals: [], claims: {}, savedToday: false, chat: [] };
let demoId = 1;

// ===== Lapisan data: Supabase (LIVE) atau memori sementara (mode demo) =====
const db = {
  async load() {
    if (!LIVE) {
      if (!S.tx.length) {
        S.tx = [[1500000, "in", "Lainnya", "Uang saku bulanan", -6], [18000, "out", "Makanan", "Nasi goreng kantin", -5], [45000, "out", "Transportasi", "Isi ulang e-money", -3], [120000, "out", "Pendidikan", "Fotokopi modul", -2]]
          .map(([amount, type, category, note, d]) => ({ id: demoId++, amount, type, category, note, date: iso(d) }));
        S.budgets = { Makanan: 400000, Transportasi: 200000, Pendidikan: 250000, Hiburan: 100000 };
        S.goals = [{ id: demoId++, name: "Laptop baru", target_amount: 5000000, saved_amount: 1200000, deadline: "" }];
      }
      return;
    }
    const uid = S.user.id;
    let p = await ok(sb.from("profiles").select("*").eq("id", uid).maybeSingle());
    if (!p) p = await ok(sb.from("profiles").upsert({ id: uid, name: (S.user.user_metadata || {}).name || "" }).select().single());
    S.profile = p;
    S.tx = (await ok(sb.from("transactions").select("*").order("date", { ascending: false }).order("created_at", { ascending: false }))).map(t => ({ ...t, amount: Number(t.amount) }));
    S.budgets = {}; (await ok(sb.from("budgets").select("*"))).forEach(b => S.budgets[b.category] = Number(b.monthly_limit));
    S.goals = (await ok(sb.from("savings_goals").select("*").order("created_at"))).map(g => ({ ...g, target_amount: Number(g.target_amount), saved_amount: Number(g.saved_amount) }));
    S.claims = {}; (await ok(sb.from("mission_claims").select("mission_id").eq("claim_date", iso(0)))).forEach(c => S.claims[c.mission_id] = true);
    S.savedToday = (await ok(sb.from("savings_contributions").select("id").gte("created_at", iso(0)))).length > 0;
  },
  async addTx(t) {
    if (!LIVE) { S.tx.unshift({ id: demoId++, ...t }); return; }
    const r = await ok(sb.from("transactions").insert(t).select().single());
    S.tx.unshift({ ...r, amount: Number(r.amount) });
  },
  async delTx(id) {
    if (LIVE) await ok(sb.from("transactions").delete().eq("id", id));
    S.tx = S.tx.filter(t => String(t.id) !== String(id));
  },
  async setBudget(category, limit) {
    if (LIVE) await ok(sb.from("budgets").upsert({ user_id: S.user.id, category, monthly_limit: limit }, { onConflict: "user_id,category" }));
    S.budgets[category] = limit;
  },
  async addGoal(g) {
    if (!LIVE) { S.goals.push({ id: demoId++, saved_amount: 0, ...g }); return; }
    const r = await ok(sb.from("savings_goals").insert(g).select().single());
    S.goals.push({ ...r, target_amount: Number(r.target_amount), saved_amount: Number(r.saved_amount) });
  },
  async addSaving(goal, amt) {
    const add = Math.min(amt, goal.target_amount - goal.saved_amount);
    if (add <= 0) return 0;
    if (LIVE) {
      await ok(sb.from("savings_contributions").insert({ goal_id: goal.id, amount: add }));
      await ok(sb.from("savings_goals").update({ saved_amount: goal.saved_amount + add }).eq("id", goal.id));
    }
    goal.saved_amount += add; S.savedToday = true;
    return add;
  },
  async saveProfile() {
    if (!LIVE) return;
    const { xp, streak_count, streak_last, freeze } = S.profile;
    await ok(sb.from("profiles").update({ xp, streak_count, streak_last, freeze }).eq("id", S.user.id));
  },
  async claim(id) {
    if (LIVE) await ok(sb.from("mission_claims").insert({ mission_id: id }));
    S.claims[id] = true;
  }
};

// ===== Perhitungan turunan dari data transaksi =====
const monthTx = () => S.tx.filter(t => t.date.startsWith(iso(0).slice(0, 7)));
const spent = c => sum(monthTx().filter(t => t.type === "out" && t.category === c));
const liveStreak = () => (S.profile.streak_last === iso(0) || S.profile.streak_last === iso(-1)) ? S.profile.streak_count : 0;
const level = () => Math.floor(S.profile.xp / 100) + 1;
const missions = () => [
  { id: "tx", name: "Catat transaksi hari ini", xp: 20, done: S.tx.some(t => t.date === iso(0)) },
  { id: "bud", name: "Jaga semua anggaran tetap aman", xp: 30, done: Object.keys(S.budgets).length > 0 && CATS.every(c => !S.budgets[c] || spent(c) <= S.budgets[c]) },
  { id: "sv", name: "Sisihkan tabungan hari ini", xp: 20, done: S.savedToday }
];
async function activity(xp) {
  const p = S.profile;
  if (p.streak_last !== iso(0)) { p.streak_count = p.streak_last === iso(-1) ? p.streak_count + 1 : 1; p.streak_last = iso(0); }
  p.xp += xp;
  await db.saveProfile();
}

// ===== Render =====
function renderHome() {
  const m = monthTx();
  $("hello").textContent = "Halo, " + (S.profile.name || "teman") + "! Saldo kamu";
  $("balance").textContent = rp(sum(S.tx.filter(t => t.type === "in")) - sum(S.tx.filter(t => t.type === "out")));
  $("totalIn").textContent = rp(sum(m.filter(t => t.type === "in")));
  $("totalOut").textContent = rp(sum(m.filter(t => t.type === "out")));
  $("txList").innerHTML = S.tx.length ? S.tx.map(t => `
    <div class="tx"><div><strong>${esc(t.note || t.category)}</strong><span class="tag">${esc(t.category)}</span><div class="muted">${t.date}</div></div>
    <div style="text-align:right"><div class="${t.type === "in" ? "inc" : "exp"}">${t.type === "in" ? "+" : "−"}${rp(t.amount)}</div>
    <button class="btn small ghost" data-del="${t.id}" style="margin-top:4px">Hapus</button></div></div>`).join("") : `<div class="empty">Belum ada transaksi.</div>`;
}
function renderBudget() {
  $("budgetList").innerHTML = CATS.map(c => {
    const lim = S.budgets[c] || 0, sp = spent(c), pct = lim ? sp / lim * 100 : 0;
    const lv = pct >= 100 ? "over" : pct >= 75 ? "warn" : "";
    const msg = pct >= 100 ? `Anggaran terlampaui ${rp(sp - lim)}.` : pct >= 90 ? "90% anggaran sudah terpakai." : pct >= 75 ? "75% anggaran sudah terpakai." : "";
    return `<div class="item"><div style="display:flex;justify-content:space-between"><strong>${c}</strong><span class="muted">${rp(sp)} / ${rp(lim)}</span></div>
      <div class="bar"><span class="${lv}" style="width:${Math.min(pct, 100)}%"></span></div>${msg ? `<div class="alert ${lv}">${msg}</div>` : ""}
      <div style="display:flex;gap:8px;align-items:center;margin-top:8px"><span class="muted">Batas:</span>
      <input class="in" type="number" min="0" value="${lim}" data-cat="${c}" style="margin:0;max-width:160px"><button class="btn small ghost" data-save="${c}">Simpan</button></div></div>`;
  }).join("");
}
function renderGoals() {
  $("goalList").innerHTML = S.goals.length ? S.goals.map(g => {
    const pct = Math.min(g.saved_amount / g.target_amount * 100, 100), done = pct >= 100;
    return `<div class="item"><div style="display:flex;justify-content:space-between"><strong>${esc(g.name)}</strong><span class="muted">${g.deadline ? "Tenggat " + g.deadline : ""}</span></div>
      <div class="muted">${rp(g.saved_amount)} dari ${rp(g.target_amount)} (${pct.toFixed(0)}%)</div><div class="bar"><span style="width:${pct}%"></span></div>
      ${done ? `<div class="alert" style="background:var(--soft);color:var(--brand)">Target tercapai!</div>` :
        `<div style="display:flex;gap:8px;margin-top:8px"><input class="in" type="number" min="1" placeholder="Nominal" data-goal="${g.id}" style="margin:0"><button class="btn small" data-add="${g.id}">Tabung</button></div>`}</div>`;
  }).join("") : `<div class="empty">Belum ada target tabungan.</div>`;
}
function renderStreak() {
  const cur = S.profile.xp % 100;
  $("streakNum").textContent = liveStreak() + " 🔥";
  $("lvlNum").textContent = level();
  $("xpText").textContent = `${cur} / 100 XP menuju level ${level() + 1} (total ${S.profile.xp} XP)`;
  $("xpBar").style.width = cur + "%";
  $("freezeNum").textContent = S.profile.freeze;
  $("missionList").innerHTML = missions().map(m => `<div class="tx"><div><strong>${m.name}</strong><div class="muted">+${m.xp} XP</div></div>${
    S.claims[m.id] ? `<span class="muted">Diklaim</span>` : m.done ? `<button class="btn small" data-claim="${m.id}">Klaim</button>` : `<span class="muted">Belum selesai</span>`}</div>`).join("");
  const b = [["Pemula", S.tx.length > 0], ["Konsisten 3 hari", liveStreak() >= 3], ["Penabung", S.goals.some(g => g.saved_amount > 0)], ["Level 2", level() >= 2], ["Konsisten 7 hari", liveStreak() >= 7]];
  $("badgeList").innerHTML = b.map(x => `<span class="tag ${x[1] ? "" : "off"}">${x[1] ? "✓ " : ""}${x[0]}</span>`).join(" ");
}
function renderChat() { $("chatBox").innerHTML = S.chat.map(m => `<div class="msg ${m.r}">${esc(m.t)}</div>`).join(""); $("chatBox").scrollTop = 1e6; }
const renderAll = () => { renderHome(); renderBudget(); renderGoals(); renderStreak(); };

// ===== Saku AI (berbasis aturan, belum memakai model AI) =====
function aiAnswer(q) {
  q = q.toLowerCase();
  const mt = monthTx(), inc = sum(mt.filter(t => t.type === "in")), out = sum(mt.filter(t => t.type === "out"));
  const top = CATS.map(c => [c, spent(c)]).sort((a, b) => b[1] - a[1])[0];
  const near = CATS.filter(c => S.budgets[c] && spent(c) >= 0.75 * S.budgets[c]);
  if (/kategori|paling|boros|besar/.test(q)) return top[1] ? `Pengeluaran terbesarmu bulan ini ada di ${top[0]}: ${rp(top[1])} (${Math.round(top[1] / out * 100)}% dari total ${rp(out)}).` : "Belum ada pengeluaran bulan ini.";
  if (/hemat|irit/.test(q)) return (top[1] ? `Mulai dari ${top[0]}: turun 10% berarti hemat sekitar ${rp(top[1] * 0.1)}. ` : "") + (near.length ? `Waspadai ${near.join(", ")} yang mendekati batas anggaran.` : "Semua anggaranmu masih aman.");
  if (/tabung|sisih/.test(q)) return inc ? `Aturan 50/30/20 menyarankan menyisihkan sekitar 20% pemasukan: ${rp(inc * 0.2)} per bulan. Jika berat, mulai dari 10% (${rp(inc * 0.1)}).` : "Catat pemasukan bulan ini dulu agar saya bisa menghitungnya.";
  if (/anggaran|budget/.test(q)) return near.length ? "Perlu diawasi: " + near.map(c => `${c} (${rp(spent(c))} dari ${rp(S.budgets[c])})`).join("; ") + "." : "Semua kategori anggaranmu di bawah 75%. Aman.";
  return "Aku belum paham pertanyaan itu. Coba tanya soal kategori pengeluaran, cara berhemat, tabungan, atau anggaran.";
}
function ask(q) { q = q.trim(); if (!q) return; S.chat.push({ r: "u", t: q }, { r: "a", t: aiAnswer(q) }); $("aiInput").value = ""; renderChat(); }

// ===== Event =====
document.querySelectorAll("nav button").forEach(b => b.onclick = () => {
  document.querySelectorAll("nav button").forEach(x => x.classList.toggle("active", x === b));
  ["home", "budget", "goals", "streak", "ai"].forEach(t => $("tab-" + t).classList.toggle("hidden", t !== b.dataset.tab));
  renderAll();
});

$("btnAddTx").onclick = guard(async () => {
  const amount = Number($("txAmount").value);
  if (!(amount > 0)) return toast("Isi nominal yang valid");
  await db.addTx({ type: $("txType").value, amount, category: $("txCat").value, note: $("txNote").value.trim(), date: iso(0) });
  $("txAmount").value = ""; $("txNote").value = "";
  await activity(10); renderAll(); toast("Transaksi tersimpan (+10 XP)");
});
$("txList").addEventListener("click", guard(async e => {
  const id = e.target.dataset.del;
  if (!id || !confirm("Hapus transaksi ini?")) return;
  await db.delTx(id); renderAll(); toast("Transaksi dihapus");
}));
$("budgetList").addEventListener("click", guard(async e => {
  const c = e.target.dataset.save; if (!c) return;
  const v = Number(document.querySelector(`input[data-cat="${c}"]`).value);
  if (!(v >= 0)) return toast("Batas tidak valid");
  await db.setBudget(c, v); renderAll(); toast("Anggaran " + c + " disimpan");
}));
$("btnAddGoal").onclick = guard(async () => {
  const name = $("goalName").value.trim(), target = Number($("goalTarget").value);
  if (!name || !(target > 0)) return toast("Lengkapi nama dan target");
  await db.addGoal({ name, target_amount: target, deadline: $("goalDeadline").value || null });
  $("goalName").value = ""; $("goalTarget").value = ""; $("goalDeadline").value = ""; renderAll(); toast("Target dibuat");
});
$("goalList").addEventListener("click", guard(async e => {
  const id = e.target.dataset.add; if (!id) return;
  const goal = S.goals.find(g => String(g.id) === id), amt = Number(document.querySelector(`input[data-goal="${id}"]`).value);
  if (!(amt > 0)) return toast("Isi nominal tabungan");
  if (await db.addSaving(goal, amt)) { await activity(5); toast("Tabungan ditambahkan (+5 XP)"); }
  renderAll();
}));
$("missionList").addEventListener("click", guard(async e => {
  const id = e.target.dataset.claim, m = id && missions().find(x => x.id === id);
  if (!m || !m.done || S.claims[id]) return;
  await db.claim(id); S.profile.xp += m.xp; await db.saveProfile(); renderAll(); toast("Misi selesai, +" + m.xp + " XP");
}));
$("btnFreeze").onclick = guard(async () => {
  const p = S.profile;
  if (p.freeze < 1) return toast("Streak Freeze habis");
  if (p.streak_last === iso(0) || p.streak_last === iso(-1)) return toast("Streak masih aman, freeze belum perlu");
  p.freeze--; p.streak_last = iso(-1); await db.saveProfile(); renderAll(); toast("Freeze dipakai, streak terselamatkan");
});
$("aiChips").innerHTML = AI_QS.map((q, i) => `<button class="chip" data-q="${i}">${q}</button>`).join("");
$("aiChips").onclick = e => { if (e.target.dataset.q) ask(AI_QS[e.target.dataset.q]); };
$("btnAsk").onclick = () => ask($("aiInput").value);
$("aiInput").onkeydown = e => { if (e.key === "Enter") ask($("aiInput").value); };
$("txCat").innerHTML = CATS.map(c => `<option>${c}</option>`).join("");

// ===== Autentikasi =====
$("btnLogin").onclick = guard(async () => {
  const { data, error } = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("password").value });
  if (error) throw error;
  S.user = data.user; await start();
});
$("btnRegister").onclick = guard(async () => {
  const name = $("name").value.trim(), email = $("email").value.trim(), password = $("password").value;
  if (!name || !email || password.length < 6) return toast("Isi nama, email, dan password minimal 6 karakter");
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
  if (error) throw error;
  if (!data.session) return toast("Cek email untuk konfirmasi, lalu masuk");
  S.user = data.user; await start();
});
$("btnLogout").onclick = guard(async () => { if (LIVE) await sb.auth.signOut(); location.reload(); });

async function start() {
  $("auth").classList.add("hidden"); $("app").classList.remove("hidden"); $("btnLogout").classList.remove("hidden");
  await db.load();
  S.chat = [{ r: "a", t: "Halo! Aku Saku AI (mode demo). Pilih pertanyaan di atas atau ketik sendiri." }];
  renderChat(); renderAll();
}
guard(async () => {
  if (!LIVE) { $("banner").classList.remove("hidden"); S.user = { id: "demo" }; return start(); }
  const { data } = await sb.auth.getSession();
  if (data.session) { S.user = data.session.user; return start(); }
  $("auth").classList.remove("hidden");
})();
