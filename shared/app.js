/* ===== Klarwerk – gemeinsame Funktionen (Speichern, Pro-Lizenz, Paywall, Drucken) ===== */
(function () {
  "use strict";
  const CFG = window.STUDIO_CONFIG || {};
  const LICENSE_KEY = "klarwerk:licenses";
  const REVALIDATE_MS = 3 * 24 * 3600 * 1000;   // alle 3 Tage im Hintergrund neu prüfen
  const OFFLINE_GRACE_MS = 21 * 24 * 3600 * 1000; // so lange gilt Pro auch ohne Internet

  let ctx = { appId: null, root: ".", features: [], onProChange: null };

  /* ---------- Helfer ---------- */
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const eurFmt = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  const numFmt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
  const eur = (n) => eurFmt.format(Number.isFinite(+n) ? +n : 0);
  const fmtNum = (n, d = 2) => new Intl.NumberFormat("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: d }).format(+n || 0);
  /** "1.234,56" oder "1234.56" → 1234.56 */
  function num(v) {
    if (typeof v === "number") return Number.isFinite(v) ? v : 0;
    let s = String(v ?? "").trim().replace(/\s|€/g, "");
    if (!s) return 0;
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }
  const round2 = (n) => Math.round((+n + Number.EPSILON) * 100) / 100;
  function dateDE(iso) {
    if (!iso) return "";
    const [y, m, d] = String(iso).slice(0, 10).split("-");
    return d && m && y ? `${d}.${m}.${y}` : iso;
  }
  const todayISO = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  function daysBetween(aISO, bISO) { // inklusive beider Tage
    const a = new Date(aISO + "T00:00:00"), b = new Date(bISO + "T00:00:00");
    return Math.round((b - a) / 86400000) + 1;
  }

  /* ---------- Speicher ---------- */
  function store(appId) {
    const key = `klarwerk:${appId}:data`;
    return {
      load(def) {
        try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : structuredClone(def); }
        catch (e) { return structuredClone(def); }
      },
      save(data) {
        try { localStorage.setItem(key, JSON.stringify(data)); return true; }
        catch (e) { toast("Speichern fehlgeschlagen – Speicher voll? Bitte Backup exportieren."); return false; }
      },
      clear() { localStorage.removeItem(key); }
    };
  }

  function download(filename, content, mime = "application/octet-stream") {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function exportBackup(appId, data) {
    download(`${appId}-backup-${todayISO()}.json`, JSON.stringify({ app: appId, version: 1, exported: new Date().toISOString(), data }, null, 2), "application/json");
    toast("Backup heruntergeladen");
  }

  function importBackup(appId, cb) {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "application/json,.json";
    inp.onchange = () => {
      const f = inp.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const obj = JSON.parse(r.result);
          if (obj.app !== appId) throw new Error("Falsches Tool");
          cb(obj.data); toast("Backup wiederhergestellt");
        } catch (e) { toast("Diese Datei ist kein gültiges Backup für dieses Tool."); }
      };
      r.readAsText(f);
    };
    inp.click();
  }

  function toCSV(rows) {
    return "﻿" + rows.map((r) => r.map((c) => {
      const s = String(c ?? "");
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(";")).join("\r\n");
  }

  /* ---------- Toast ---------- */
  function toast(msg, ms = 2600) {
    let wrap = $(".toast-wrap");
    if (!wrap) { wrap = document.createElement("div"); wrap.className = "toast-wrap"; document.body.appendChild(wrap); }
    const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
    wrap.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  /* ---------- Modal ---------- */
  function modal(html, { onOpen } = {}) {
    const bd = document.createElement("div");
    bd.className = "modal-backdrop";
    bd.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><button class="modal-close" aria-label="Schließen">×</button>${html}</div>`;
    const close = () => { bd.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    bd.addEventListener("click", (e) => { if (e.target === bd || e.target.classList.contains("modal-close")) close(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(bd);
    if (onOpen) onOpen(bd.querySelector(".modal"), close);
    return close;
  }

  function confirmDialog(text, okLabel = "Löschen") {
    return new Promise((resolve) => {
      let done = false;
      const close = modal(`<h3>Bist du sicher?</h3><p>${esc(text)}</p><div class="row" style="justify-content:flex-end"><button class="btn" data-no>Abbrechen</button><button class="btn btn-primary" data-yes>${esc(okLabel)}</button></div>`, {
        onOpen(m, c) {
          m.querySelector("[data-no]").onclick = () => { done = true; c(); resolve(false); };
          m.querySelector("[data-yes]").onclick = () => { done = true; c(); resolve(true); };
        }
      });
      void close; void done;
    });
  }

  /* ---------- Lizenzen ---------- */
  function getLicenses() {
    try { return JSON.parse(localStorage.getItem(LICENSE_KEY)) || []; } catch (e) { return []; }
  }
  function setLicenses(list) { localStorage.setItem(LICENSE_KEY, JSON.stringify(list)); }

  function licenseFor(appId) {
    const now = Date.now();
    return getLicenses().find((l) => (l.scope === "bundle" || l.scope === appId) && (l.mode === "demo" || now - l.validatedAt < OFFLINE_GRACE_MS));
  }
  function isPro(appId = ctx.appId) { return !!licenseFor(appId); }

  function scopeForProduct(productId) {
    if (CFG.bundle && CFG.bundle.productId && +CFG.bundle.productId === +productId) return "bundle";
    for (const [id, p] of Object.entries(CFG.products || {})) if (p.productId && +p.productId === +productId) return id;
    return null;
  }

  async function lsRequest(path, params) {
    const res = await fetch(`https://api.lemonsqueezy.com/v1/licenses/${path}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params)
    });
    let json = {};
    try { json = await res.json(); } catch (e) { /* ignore */ }
    return json;
  }

  async function activateKey(appId, rawKey) {
    const key = String(rawKey || "").trim();
    if (!key) throw new Error("Bitte gib deinen Lizenzschlüssel ein.");
    const list = getLicenses().filter((l) => l.key !== key);

    if (CFG.licenseMode === "demo") {
      if ((CFG.demoKeys || []).includes(key)) {
        list.push({ key, scope: "bundle", mode: "demo", validatedAt: Date.now() });
        setLicenses(list); return "bundle";
      }
      throw new Error("Ungültiger Schlüssel.");
    }

    let json;
    try {
      json = await lsRequest("activate", { license_key: key, instance_name: `${location.hostname || "lokal"} · ${navigator.platform || "Browser"}`.slice(0, 60) });
    } catch (e) { throw new Error("Keine Verbindung zum Lizenzserver. Bitte prüfe deine Internetverbindung."); }

    if (!json.activated) {
      const msg = json.error || "";
      if (/limit/i.test(msg)) throw new Error("Dieser Schlüssel ist schon auf zu vielen Geräten aktiv. Entferne ihn auf einem anderen Gerät oder kontaktiere uns.");
      throw new Error(msg ? `Aktivierung fehlgeschlagen: ${msg}` : "Ungültiger Schlüssel.");
    }
    const status = json.license_key && json.license_key.status;
    if (status && !["active", "inactive"].includes(status)) throw new Error("Diese Lizenz ist abgelaufen oder deaktiviert. Bitte verlängere dein Abo.");
    const productId = json.meta && json.meta.product_id;
    let scope = scopeForProduct(productId);
    if (!scope) {
      // Noch keine productIds hinterlegt → großzügig: Schlüssel gilt für das aktuelle Tool
      const anyConfigured = (CFG.bundle && CFG.bundle.productId) || Object.values(CFG.products || {}).some((p) => p.productId);
      if (anyConfigured) throw new Error("Dieser Schlüssel gehört zu einem anderen Produkt.");
      scope = appId;
    }
    list.push({ key, scope, mode: "lemonsqueezy", instanceId: json.instance && json.instance.id, productId, validatedAt: Date.now() });
    setLicenses(list);
    return scope;
  }

  async function revalidateAll() {
    if (CFG.licenseMode === "demo") return;
    const list = getLicenses();
    let changed = false;
    for (const l of list) {
      if (l.mode !== "lemonsqueezy" || Date.now() - l.validatedAt < REVALIDATE_MS) continue;
      try {
        const json = await lsRequest("validate", { license_key: l.key, ...(l.instanceId ? { instance_id: l.instanceId } : {}) });
        if (json.valid) { l.validatedAt = Date.now(); changed = true; }
        else if (json.license_key || json.error) { l.invalid = true; changed = true; }
      } catch (e) { /* offline: Kulanzzeit greift */ }
    }
    if (changed) {
      setLicenses(list.filter((l) => !l.invalid));
      refreshProUI();
    }
  }

  async function removeLicense(key) {
    const list = getLicenses();
    const l = list.find((x) => x.key === key);
    if (l && l.mode === "lemonsqueezy" && l.instanceId) {
      try { await lsRequest("deactivate", { license_key: l.key, instance_id: l.instanceId }); } catch (e) { /* egal */ }
    }
    setLicenses(list.filter((x) => x.key !== key));
    refreshProUI();
  }

  /* ---------- Paywall ---------- */
  function product(appId = ctx.appId) { return (CFG.products || {})[appId] || {}; }

  function openPaywall(reason) {
    const appId = ctx.appId;
    if (isPro(appId)) return openProManager();
    const p = product(appId);
    const b = CFG.bundle || {};
    const feats = (ctx.features || []).map((f) => `<li>${esc(f)}</li>`).join("");
    const checkout = (url, label, primary) => url
      ? `<a class="btn ${primary ? "btn-primary" : ""} btn-block" href="${esc(url)}" target="_blank" rel="noopener">${label}</a>`
      : `<button class="btn ${primary ? "btn-primary" : ""} btn-block" data-nocheckout>${label}</button>`;
    modal(`
      <span class="badge badge-pro">PRO</span>
      <h2 class="mt-1">${esc(p.name || "Pro")} freischalten</h2>
      ${reason ? `<div class="alert alert-info mt-1">${esc(reason)}</div>` : ""}
      <ul class="features">${feats}</ul>
      <div class="stack">
        ${checkout(p.checkoutUrl, `Pro holen – ${esc(p.price || "")}`, true)}
        ${p.priceYearly ? `<div class="muted" style="text-align:center;font-size:.85rem">oder ${esc(p.priceYearly)} · jederzeit kündbar</div>` : ""}
        ${b.name ? checkout(b.checkoutUrl, `Alle 5 Tools: ${esc(b.name)} – ${esc(b.price)}`, false) : ""}
      </div>
      <div class="divider">Schon gekauft?</div>
      <form class="row" data-activate>
        <input name="key" placeholder="Lizenzschlüssel einfügen" autocomplete="off" style="flex:1;min-width:200px" />
        <button class="btn btn-primary" type="submit">Aktivieren</button>
      </form>
      <p class="muted mt-1" style="font-size:.82rem">Den Schlüssel bekommst du direkt nach dem Kauf per E-Mail.
      ${CFG.licenseMode === "demo" ? `<br><strong>Testmodus:</strong> Schlüssel <kbd>${esc((CFG.demoKeys || [])[0] || "")}</kbd> funktioniert.` : ""}</p>
      <p class="err alert alert-bad hidden mt-1"></p>
    `, {
      onOpen(m, close) {
        $$("[data-nocheckout]", m).forEach((b) => b.onclick = () => toast("Der Bezahl-Link ist noch nicht eingerichtet (siehe README)."));
        $("[data-activate]", m).onsubmit = async (e) => {
          e.preventDefault();
          const btn = $("button[type=submit]", e.target); const err = $(".err", m);
          btn.disabled = true; btn.textContent = "Prüfe…"; err.classList.add("hidden");
          try {
            const scope = await activateKey(appId, e.target.key.value);
            close(); refreshProUI();
            toast(scope === "bundle" ? "Pro für alle Tools aktiviert 🎉" : "Pro aktiviert 🎉");
          } catch (ex) {
            err.textContent = ex.message; err.classList.remove("hidden");
          } finally { btn.disabled = false; btn.textContent = "Aktivieren"; }
        };
      }
    });
  }

  function openProManager() {
    const l = licenseFor(ctx.appId);
    if (!l) return openPaywall();
    const masked = l.key.length > 8 ? l.key.slice(0, 4) + "…" + l.key.slice(-4) : l.key;
    modal(`
      <span class="badge badge-pro">PRO aktiv</span>
      <h2 class="mt-1">Deine Lizenz</h2>
      <p>Schlüssel: <kbd>${esc(masked)}</kbd><br>Gilt für: <strong>${l.scope === "bundle" ? "alle Tools" : esc(product(l.scope).name || l.scope)}</strong></p>
      <p class="muted" style="font-size:.9rem">Abo verwalten oder kündigen kannst du jederzeit über den Link in deiner Kauf-E-Mail${CFG.licenseMode !== "demo" ? ` oder unter <a href="https://app.lemonsqueezy.com/my-orders" target="_blank" rel="noopener">Meine Bestellungen</a>` : ""}.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn btn-danger" data-remove>Von diesem Gerät entfernen</button></div>
    `, {
      onOpen(m, close) {
        $("[data-remove]", m).onclick = async () => { await removeLicense(l.key); close(); toast("Lizenz von diesem Gerät entfernt"); };
      }
    });
  }

  /** Gibt true zurück, wenn Pro aktiv – sonst Paywall öffnen. */
  function requirePro(reason) {
    if (isPro()) return true;
    openPaywall(reason);
    return false;
  }

  function refreshProUI(silent) {
    const pro = isPro();
    $$("[data-pro-button]").forEach((el) => {
      el.innerHTML = pro ? `<span class="badge badge-pro">PRO</span> aktiv` : "Pro holen";
      el.classList.toggle("btn-primary", !pro);
    });
    $$("[data-if-pro]").forEach((el) => el.classList.toggle("hidden", !pro));
    $$("[data-if-free]").forEach((el) => el.classList.toggle("hidden", pro));
    if (ctx.onProChange && !silent) ctx.onProChange(pro);
  }

  /* ---------- Drucken / PDF ---------- */
  function printDoc(html, { watermark = false, title } = {}) {
    const root = document.createElement("div");
    root.className = "print-root";
    root.innerHTML = `${watermark ? `<div class="watermark">Kostenlose Version</div>` : ""}<div class="doc">${html}${watermark ? `<div class="doc-footer-free">Erstellt mit der kostenlosen Version von ${esc(CFG.brand || "")} · ohne Wasserzeichen mit Pro</div>` : ""}</div>`;
    document.body.appendChild(root);
    document.body.classList.add("print-mode");
    const oldTitle = document.title;
    if (title) document.title = title;
    const cleanup = () => {
      document.body.classList.remove("print-mode"); root.remove(); document.title = oldTitle;
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    setTimeout(() => { window.print(); setTimeout(() => { if (document.body.contains(root)) cleanup(); }, 1500); }, 50);
  }

  /* ---------- Kopf- & Fußzeile ---------- */
  function renderChrome() {
    const brand = CFG.brand || "Klarwerk";
    const h = $("#site-header");
    if (h) {
      h.className = "site-header no-print";
      h.innerHTML = `<div class="container">
        <a class="logo" href="${ctx.root}/index.html"><span class="logo-mark">${esc(brand[0])}</span>${esc(brand)}${ctx.title ? ` <small>/ ${esc(ctx.title)}</small>` : ""}</a>
        <span class="header-spacer"></span>
        <nav class="header-nav">
          <a href="${ctx.root}/index.html#tools">Alle Tools</a>
          ${ctx.appId ? `<a href="#preise">Preise</a><button class="btn btn-sm" data-pro-button></button>` : ""}
        </nav></div>`;
      const pb = $("[data-pro-button]", h);
      if (pb) pb.onclick = () => (isPro() ? openProManager() : openPaywall());
    }
    const f = $("#site-footer");
    if (f) {
      f.className = "site-footer no-print";
      f.innerHTML = `<div class="container">
        <div>© ${new Date().getFullYear()} ${esc(brand)} · 🔒 Deine Eingaben bleiben auf deinem Gerät.</div>
        <div class="footer-links">
          <a href="${ctx.root}/index.html#tools">Alle Tools</a>
          <a href="${ctx.root}/impressum.html">Impressum</a>
          <a href="${ctx.root}/datenschutz.html">Datenschutz</a>
          <a href="${ctx.root}/agb.html">AGB</a>
        </div></div>`;
    }
    $$("[data-brand]").forEach((el) => (el.textContent = brand));
    // Preise in die Seite schreiben
    const p = product();
    $$("[data-price]").forEach((el) => (el.textContent = p.price || ""));
    $$("[data-price-yearly]").forEach((el) => (el.textContent = p.priceYearly || ""));
    $$("[data-bundle-price]").forEach((el) => (el.textContent = (CFG.bundle || {}).price || ""));
    $$("[data-open-paywall]").forEach((el) => (el.onclick = (e) => { e.preventDefault(); openPaywall(); }));
  }

  function init(opts = {}) {
    ctx = { ...ctx, ...opts };
    renderChrome();
    refreshProUI(true);
    revalidateAll();
    // Lizenz in anderem Tab aktiviert → hier übernehmen
    window.addEventListener("storage", (e) => { if (e.key === LICENSE_KEY) refreshProUI(); });
  }

  /** Tabs: <div class="tabs"><button data-tab="x">…</button></div> + <section class="tab-panel" data-panel="x"> */
  function tabs(container, onChange) {
    const btns = $$("[data-tab]", container);
    const show = (name) => {
      btns.forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
      $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== name));
      if (onChange) onChange(name);
    };
    btns.forEach((b) => (b.onclick = () => show(b.dataset.tab)));
    return show;
  }

  /* ---------- Formular-Bindung ---------- */
  function setPath(obj, path, val) {
    const parts = path.split(".");
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (o[parts[i]] === undefined || o[parts[i]] === null) o[parts[i]] = {};
      o = o[parts[i]];
    }
    o[parts[parts.length - 1]] = val;
  }
  function getPath(obj, path) { return path.split(".").reduce((o, p) => (o == null ? o : o[p]), obj); }
  /** Verbindet alle [data-bind="pfad"]-Felder in root mit obj. */
  function bind(root, obj, { onInput, onChange } = {}) {
    $$("[data-bind]", root).forEach((el) => {
      const path = el.dataset.bind;
      const read = () => (el.type === "checkbox" ? el.checked : el.value);
      el.addEventListener("input", () => { setPath(obj, path, read()); if (onInput) onInput(path, el); });
      el.addEventListener("change", () => { setPath(obj, path, read()); if (onChange) onChange(path, el); });
    });
  }

  /* ---------- Bilder (IndexedDB, damit localStorage nicht vollläuft) ---------- */
  const idb = (() => {
    let dbp;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open("klarwerk-files", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("files");
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }));
    const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction("files", mode); const st = t.objectStore("files"); const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
    return {
      put: (k, v) => tx("readwrite", (s) => s.put(v, k)),
      get: (k) => tx("readonly", (s) => s.get(k)),
      del: (k) => tx("readwrite", (s) => s.delete(k))
    };
  })();

  /** Bilddatei → verkleinerte JPEG-DataURL */
  function resizeImage(file, max = 1280, quality = 0.72) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        resolve(c.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }

  /** Unterschriftenfeld auf einem <canvas>. Gibt {clear, toDataURL, isEmpty} zurück. */
  function signaturePad(canvas, onEnd) {
    const ctx2 = canvas.getContext("2d");
    let drawing = false, empty = true, last = null;
    const fit = () => {
      const r = canvas.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
      const data = empty ? null : canvas.toDataURL();
      canvas.width = r.width * dpr; canvas.height = r.height * dpr;
      ctx2.scale(dpr, dpr); ctx2.lineWidth = 2.2; ctx2.lineCap = "round"; ctx2.lineJoin = "round"; ctx2.strokeStyle = "#111";
      if (data) { const im = new Image(); im.onload = () => ctx2.drawImage(im, 0, 0, r.width, r.height); im.src = data; }
    };
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", (e) => { drawing = true; last = pos(e); canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener("pointermove", (e) => {
      if (!drawing) return; const p = pos(e);
      ctx2.beginPath(); ctx2.moveTo(last.x, last.y); ctx2.lineTo(p.x, p.y); ctx2.stroke(); last = p; empty = false;
    });
    const end = () => { if (drawing) { drawing = false; if (onEnd) onEnd(); } };
    canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
    fit();
    return {
      clear() { ctx2.clearRect(0, 0, canvas.width, canvas.height); empty = true; },
      isEmpty: () => empty,
      toDataURL: () => (empty ? "" : canvas.toDataURL("image/png")),
      load(url) { if (!url) return; const im = new Image(); im.onload = () => { const r = canvas.getBoundingClientRect(); ctx2.drawImage(im, 0, 0, r.width, r.height); empty = false; }; im.src = url; }
    };
  }

  window.Studio = {
    setPath, getPath, bind, idb, resizeImage, signaturePad,
    $, $$, esc, uid, eur, num, fmtNum, round2, numFmt, dateDE, todayISO, daysBetween,
    store, download, exportBackup, importBackup, toCSV, toast, modal, confirmDialog,
    isPro, requirePro, openPaywall, openProManager, refreshProUI, printDoc, init, tabs, config: CFG
  };
})();
