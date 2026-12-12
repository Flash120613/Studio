/* Wohnungsübergabeprotokoll */
(function () {
  "use strict";
  const S = window.Studio;
  const { $, $$, esc, dateDE, uid } = S;
  const APP = "uebergabe";
  const FREE_MAX = 1;
  const db = S.store(APP);

  const BASE_ITEMS = ["Wände / Tapeten", "Decke", "Fußboden", "Fenster & Rahmen", "Türen & Zargen", "Heizkörper", "Steckdosen & Schalter"];
  const ROOMS = {
    "Flur": [...BASE_ITEMS, "Wohnungstür", "Klingel / Gegensprechanlage"],
    "Wohnzimmer": BASE_ITEMS,
    "Schlafzimmer": BASE_ITEMS,
    "Kinderzimmer": BASE_ITEMS,
    "Küche": [...BASE_ITEMS, "Spüle & Armatur", "Herd / Backofen", "Kühlschrank", "Dunstabzug", "Fliesenspiegel"],
    "Bad": [...BASE_ITEMS.filter((i) => i !== "Steckdosen & Schalter"), "WC", "Waschbecken & Armatur", "Dusche / Badewanne", "Fliesen & Fugen", "Spiegel / Schrank", "Lüftung"],
    "Balkon / Terrasse": ["Boden", "Geländer", "Markise", "Außenwand"],
    "Keller": ["Tür & Schloss", "Boden", "Wände", "Licht"]
  };
  const DEFAULT_ROOMS = ["Flur", "Wohnzimmer", "Schlafzimmer", "Küche", "Bad", "Balkon / Terrasse", "Keller"];
  const STATES = { ok: "in Ordnung", gebrauch: "Gebrauchsspuren", mangel: "Mangel" };

  S.init({
    appId: APP, root: "..", title: "Übergabeprotokoll",
    features: ["Unbegrenzt viele Protokolle", "Fotos direkt im PDF", "Auszugsprotokoll aus Einzug erstellen, mit Vergleich", "PDF ohne Wasserzeichen"],
    onProChange: () => render()
  });

  let state = db.load({ list: [], currentId: null });
  const save = () => db.save(state);
  const cur = () => state.list.find((p) => p.id === state.currentId) || null;

  function newProtocol(typ = "einzug") {
    return {
      id: uid(), typ, datum: S.todayISO(), uhrzeit: new Date().toTimeString().slice(0, 5),
      objekt: { adresse: "", lage: "" },
      vermieter: { name: "", adresse: "" },
      mieter: { name: "", adresse: "" },
      anwesend: "",
      zaehler: [
        { id: uid(), art: "Strom", nr: "", stand: "" },
        { id: uid(), art: "Gas", nr: "", stand: "" },
        { id: uid(), art: "Kaltwasser", nr: "", stand: "" },
        { id: uid(), art: "Warmwasser", nr: "", stand: "" }
      ],
      schluessel: [
        { id: uid(), art: "Haustür / Wohnungstür", anzahl: "2" },
        { id: uid(), art: "Briefkasten", anzahl: "1" },
        { id: uid(), art: "Keller", anzahl: "1" }
      ],
      raeume: DEFAULT_ROOMS.map(makeRoom),
      sonstiges: "", vereinbarungen: "", kaution: "",
      sig: { vermieter: "", mieter: "" }
    };
  }
  function makeRoom(name) {
    return { id: uid(), name, items: (ROOMS[name] || BASE_ITEMS).map((n) => ({ id: uid(), name: n, z: "ok", notiz: "" })), fotos: [] };
  }

  /* ---------- Rendering ---------- */
  function renderList() {
    const ul = $("#list");
    if (!state.list.length) { ul.innerHTML = `<li class="muted" style="font-size:.9rem;padding:6px 10px">Noch leer</li>`; return; }
    ul.innerHTML = state.list.map((p) => `<li><button data-id="${p.id}" class="${p.id === state.currentId ? "active" : ""}">
      <span>${p.typ === "einzug" ? "⬇" : "⬆"} ${esc(p.objekt.adresse || p.mieter.name || "Ohne Adresse")}</span><small>${dateDE(p.datum)}</small></button></li>`).join("");
    $$("button[data-id]", ul).forEach((b) => (b.onclick = () => { state.currentId = b.dataset.id; save(); render(); }));
  }

  function inp(path, v, attrs = "") { return `<input data-bind="${path}" value="${esc(v ?? "")}" ${attrs} />`; }

  function render() {
    renderList();
    const p = cur(); const ed = $("#editor");
    if (!p) {
      ed.innerHTML = `<div class="card empty"><div class="big">🔑</div><h3>Neues Übergabeprotokoll</h3><p>Wähle, ob es um einen Einzug oder Auszug geht.</p>
      <div class="row" style="justify-content:center"><button class="btn btn-primary" data-new="einzug">Einzug</button><button class="btn btn-primary" data-new="auszug">Auszug</button></div></div>`;
      $$("[data-new]", ed).forEach((b) => (b.onclick = () => create(b.dataset.new)));
      return;
    }
    const pro = S.isPro();
    const prev = p.vergleichMit ? state.list.find((x) => x.id === p.vergleichMit) : null;
    const prevItem = (ri, ii) => { if (!prev) return null; const r = prev.raeume.find((x) => x.name === p.raeume[ri].name); return r ? r.items.find((x) => x.name === p.raeume[ri].items[ii].name) : null; };
    const mangelCount = p.raeume.reduce((s, r) => s + r.items.filter((i) => i.z === "mangel").length, 0);

    ed.innerHTML = `
      <div class="card">
        <div class="row-between">
          <div class="row"><span class="badge ${p.typ === "einzug" ? "badge-ok" : "badge-warn"}">${p.typ === "einzug" ? "Einzug" : "Auszug"}</span>
          ${mangelCount ? `<span class="badge badge-bad">${mangelCount} Mängel</span>` : ""}
          ${prev ? `<span class="badge">Vergleich mit Einzug vom ${dateDE(prev.datum)}</span>` : ""}</div>
          <div class="row">
            ${p.typ === "einzug" ? `<button class="btn btn-sm" data-act="to-auszug">Auszug daraus erstellen ${pro ? "" : '<span class="badge badge-pro">PRO</span>'}</button>` : ""}
            <button class="btn btn-sm btn-danger" data-act="delete">Löschen</button>
          </div>
        </div>
        <div class="grid grid-2 mt-2">
          <div class="field"><label>Art</label><select data-bind="typ" data-rr><option value="einzug" ${p.typ === "einzug" ? "selected" : ""}>Einzug (Übergabe an Mieter)</option><option value="auszug" ${p.typ === "auszug" ? "selected" : ""}>Auszug (Rückgabe an Vermieter)</option></select></div>
          <div class="row" style="gap:10px"><div class="field" style="flex:1"><label>Datum</label>${inp("datum", p.datum, 'type="date"')}</div><div class="field" style="width:120px"><label>Uhrzeit</label>${inp("uhrzeit", p.uhrzeit, 'type="time"')}</div></div>
          <div class="field"><label>Adresse der Wohnung</label>${inp("objekt.adresse", p.objekt.adresse, 'placeholder="Straße Nr., PLZ Ort" data-list')}</div>
          <div class="field"><label>Lage</label>${inp("objekt.lage", p.objekt.lage, 'placeholder="z. B. 2. OG rechts"')}</div>
          <div class="field"><label>Vermieter</label>${inp("vermieter.name", p.vermieter.name)}</div>
          <div class="field"><label>Mieter</label>${inp("mieter.name", p.mieter.name, "data-list")}</div>
          ${p.typ === "auszug" ? `<div class="field" style="grid-column:1/-1"><label>Neue Anschrift des Mieters</label>${inp("mieter.adresse", p.mieter.adresse, 'placeholder="für Kautionsabrechnung & Nebenkosten"')}</div>` : ""}
          <div class="field" style="grid-column:1/-1"><label>Weitere Anwesende</label>${inp("anwesend", p.anwesend, 'placeholder="z. B. Hausverwaltung, Zeugen"')}</div>
        </div>
      </div>

      <div class="card">
        <h3>Zählerstände</h3>
        <div class="table-wrap"><table class="table"><thead><tr><th>Zähler</th><th>Zählernummer</th><th class="num">Stand</th><th></th></tr></thead><tbody>
          ${p.zaehler.map((z, i) => `<tr><td>${inp(`zaehler.${i}.art`, z.art)}</td><td>${inp(`zaehler.${i}.nr`, z.nr)}</td><td style="width:140px">${inp(`zaehler.${i}.stand`, z.stand, 'class="num" inputmode="decimal"')}</td><td><button class="icon-btn" data-del="zaehler" data-i="${i}">✕</button></td></tr>`).join("")}
        </tbody></table></div>
        <button class="btn btn-sm mt-1" data-add="zaehler">+ Zähler</button>
      </div>

      <div class="card">
        <h3>Schlüssel</h3>
        <div class="table-wrap"><table class="table"><thead><tr><th>Schlüssel</th><th class="num">Anzahl</th><th></th></tr></thead><tbody>
          ${p.schluessel.map((k, i) => `<tr><td>${inp(`schluessel.${i}.art`, k.art)}</td><td style="width:110px">${inp(`schluessel.${i}.anzahl`, k.anzahl, 'class="num" inputmode="numeric"')}</td><td><button class="icon-btn" data-del="schluessel" data-i="${i}">✕</button></td></tr>`).join("")}
        </tbody></table></div>
        <button class="btn btn-sm mt-1" data-add="schluessel">+ Schlüssel</button>
      </div>

      ${p.raeume.map((r, ri) => {
        const m = r.items.filter((i) => i.z === "mangel").length;
        return `<details class="card room-card" ${r._open !== false ? "open" : ""} data-room="${ri}">
          <summary><span>${esc(r.name)} ${m ? `<span class="badge badge-bad">${m} Mangel</span>` : ""}</span></summary>
          <div class="mt-1">
            ${r.items.map((it, ii) => { const pi = prevItem(ri, ii); return `<div class="item-row">
              <span class="item-name">${esc(it.name)}</span>
              <span class="state-btns" data-ri="${ri}" data-ii="${ii}">${Object.entries(STATES).map(([v, l]) => `<button data-v="${v}" class="${it.z === v ? "on" : ""}">${l}</button>`).join("")}</span>
              ${it.z !== "ok" || it.notiz ? `<div class="item-note">${inp(`raeume.${ri}.items.${ii}.notiz`, it.notiz, 'placeholder="Beschreibung, z. B. Kratzer 10 cm neben Tür"')}</div>` : ""}
              ${pi ? `<div class="prev">Beim Einzug: <b>${STATES[pi.z]}</b>${pi.notiz ? ` – ${esc(pi.notiz)}` : ""}${pi.z !== it.z ? " ⚠ geändert" : ""}</div>` : ""}
            </div>`; }).join("")}
            <div class="row mt-1">
              <input placeholder="Weiteren Punkt hinzufügen…" data-additem="${ri}" style="flex:1;min-width:160px" />
              <label class="btn btn-sm">📷 Foto${pro ? "" : ' <span class="badge badge-pro">PRO</span>'}<input type="file" accept="image/*" capture="environment" multiple hidden data-photo="${ri}" /></label>
              <button class="btn btn-sm btn-ghost" data-delroom="${ri}">Raum entfernen</button>
            </div>
            <div class="photos" data-photos="${ri}"></div>
          </div>
        </details>`;
      }).join("")}
      <div class="card">
        <div class="row">
          <select id="room-add" style="max-width:260px"><option value="">+ Raum hinzufügen…</option>${Object.keys(ROOMS).map((n) => `<option>${n}</option>`).join("")}<option value="__custom">Eigener Raum…</option></select>
        </div>
      </div>

      <div class="card">
        <h3>Sonstiges & Vereinbarungen</h3>
        <div class="stack">
          <div class="field"><label>Weitere Feststellungen</label><textarea data-bind="sonstiges" placeholder="z. B. Einbauküche gehört dem Vermieter, Rauchmelder in allen Räumen vorhanden">${esc(p.sonstiges)}</textarea></div>
          <div class="field"><label>Vereinbarungen</label><textarea data-bind="vereinbarungen" placeholder="z. B. Mieter lässt Bohrlöcher im Bad bis 15.03. fachgerecht verschließen">${esc(p.vereinbarungen)}</textarea></div>
          ${p.typ === "auszug" ? `<div class="field"><label>Hinweis zur Kaution</label>${inp("kaution", p.kaution, 'placeholder="z. B. Kaution 1.500 € – Abrechnung nach Nebenkostenabrechnung"')}</div>` : ""}
        </div>
      </div>

      <div class="card">
        <h3>Unterschriften</h3>
        <p class="muted" style="font-size:.9rem">Mit dem Finger oder der Maus unterschreiben. Mit der Unterschrift bestätigen beide, dass das Protokoll den Zustand richtig wiedergibt.</p>
        <div class="grid grid-2">
          ${["vermieter", "mieter"].map((who) => `<div><div class="label">${who === "vermieter" ? "Vermieter" : "Mieter"}</div><canvas class="sigpad" data-sig="${who}"></canvas><button class="btn btn-sm btn-ghost mt-1" data-sigclear="${who}">Löschen</button></div>`).join("")}
        </div>
      </div>

      <div class="card row-between" style="position:sticky;bottom:10px;z-index:5;padding:12px 16px">
        <span class="muted" style="font-size:.85rem">✓ automatisch gespeichert</span>
        <button class="btn btn-primary" data-act="print">PDF erstellen</button>
      </div>`;

    S.bind(ed, p, {
      onInput: (path) => { save(); if (/^(objekt\.adresse|mieter\.name)$/.test(path)) renderList(); },
      onChange: (path, el) => { save(); if (el.hasAttribute("data-rr")) rerender(); }
    });
    bindActions(ed, p);
    renderPhotos(p);
    // Unterschriften
    $$("[data-sig]", ed).forEach((c) => {
      const who = c.dataset.sig;
      const pad = S.signaturePad(c, () => { p.sig[who] = pad.toDataURL(); save(); });
      pad.load(p.sig[who]);
      $(`[data-sigclear="${who}"]`, ed).onclick = () => { pad.clear(); p.sig[who] = ""; save(); };
    });
  }

  function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }

  async function renderPhotos(p) {
    for (const [ri, r] of p.raeume.entries()) {
      const box = $(`[data-photos="${ri}"]`); if (!box) continue;
      box.innerHTML = "";
      for (const fid of r.fotos || []) {
        const url = await S.idb.get(fid).catch(() => null); if (!url) continue;
        const d = document.createElement("div"); d.className = "ph";
        d.innerHTML = `<img src="${url}" alt="Foto ${esc(r.name)}" /><button title="Foto entfernen">✕</button>`;
        d.querySelector("button").onclick = async () => { r.fotos = r.fotos.filter((x) => x !== fid); await S.idb.del(fid); save(); d.remove(); };
        box.appendChild(d);
      }
    }
  }

  function bindActions(ed, p) {
    $$(".state-btns", ed).forEach((g) => $$("button", g).forEach((b) => (b.onclick = () => {
      const it = p.raeume[+g.dataset.ri].items[+g.dataset.ii];
      it.z = b.dataset.v; save(); rerender();
      if (it.z !== "ok") setTimeout(() => { const f = $(`[data-bind="raeume.${g.dataset.ri}.items.${g.dataset.ii}.notiz"]`); if (f) f.focus(); }, 30);
    })));
    $$("details[data-room]", ed).forEach((d) => d.addEventListener("toggle", () => { p.raeume[+d.dataset.room]._open = d.open; save(); }));
    $$("[data-add]", ed).forEach((b) => (b.onclick = () => {
      const k = b.dataset.add; p[k].push(k === "zaehler" ? { id: uid(), art: "", nr: "", stand: "" } : { id: uid(), art: "", anzahl: "1" }); save(); rerender();
    }));
    $$("[data-del]", ed).forEach((b) => (b.onclick = () => { p[b.dataset.del].splice(+b.dataset.i, 1); save(); rerender(); }));
    $$("[data-additem]", ed).forEach((i) => i.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !i.value.trim()) return;
      p.raeume[+i.dataset.additem].items.push({ id: uid(), name: i.value.trim(), z: "ok", notiz: "" }); save(); rerender();
    }));
    $$("[data-delroom]", ed).forEach((b) => (b.onclick = async () => {
      if (!(await S.confirmDialog(`Raum „${p.raeume[+b.dataset.delroom].name}“ entfernen?`, "Entfernen"))) return;
      const r = p.raeume.splice(+b.dataset.delroom, 1)[0]; (r.fotos || []).forEach((f) => S.idb.del(f)); save(); rerender();
    }));
    $("#room-add", ed).onchange = (e) => {
      let name = e.target.value; if (!name) return;
      if (name === "__custom") { name = prompt("Name des Raums:"); if (!name) { e.target.value = ""; return; } }
      p.raeume.push(makeRoom(name)); save(); rerender();
    };
    $$("[data-photo]", ed).forEach((inpEl) => {
      inpEl.closest("label").addEventListener("click", (e) => { if (!S.isPro()) { e.preventDefault(); S.openPaywall("Fotos im Protokoll sind Teil von Pro. Sie sind dein stärkster Beweis bei Streit um die Kaution."); } });
      inpEl.onchange = async () => {
        const r = p.raeume[+inpEl.dataset.photo];
        r.fotos = r.fotos || [];
        for (const f of inpEl.files) {
          try { const url = await S.resizeImage(f, 1280, 0.7); const fid = "uebergabe-" + uid(); await S.idb.put(fid, url); r.fotos.push(fid); }
          catch (e) { S.toast("Foto konnte nicht gelesen werden"); }
        }
        save(); renderPhotos(p);
      };
    });
    const on = (act, fn) => { const b = $(`[data-act="${act}"]`, ed); if (b) b.onclick = fn; };
    on("delete", async () => {
      if (!(await S.confirmDialog("Dieses Protokoll endgültig löschen?"))) return;
      p.raeume.forEach((r) => (r.fotos || []).forEach((f) => S.idb.del(f)));
      state.list = state.list.filter((x) => x.id !== p.id); state.currentId = state.list[0]?.id || null; save(); render();
    });
    on("to-auszug", () => {
      if (!S.requirePro("Mit Pro erstellst du aus dem Einzugsprotokoll ein Auszugsprotokoll und siehst bei jedem Punkt, wie der Zustand beim Einzug war.")) return;
      const n = JSON.parse(JSON.stringify(p));
      n.id = uid(); n.typ = "auszug"; n.datum = S.todayISO(); n.vergleichMit = p.id; n.sig = { vermieter: "", mieter: "" };
      n.zaehler.forEach((z) => (z.stand = "")); n.raeume.forEach((r) => { r.fotos = []; r.items.forEach((i) => { i.z = "ok"; i.notiz = ""; }); });
      n.vereinbarungen = ""; n.sonstiges = "";
      state.list.push(n); state.currentId = n.id; save(); render(); window.scrollTo({ top: $("#app").offsetTop - 70 });
      S.toast("Auszugsprotokoll erstellt – der Einzugszustand wird bei jedem Punkt angezeigt");
    });
    on("print", () => printProtocol(p));
  }

  function create(typ) {
    if (!S.isPro() && state.list.length >= FREE_MAX) return S.openPaywall("Die kostenlose Version speichert ein Protokoll. Lösche das alte (nachdem du das PDF gespeichert hast) oder hole dir Pro für unbegrenzt viele.");
    const p = newProtocol(typ);
    state.list.push(p); state.currentId = p.id; save(); render();
  }

  /* ---------- PDF ---------- */
  async function printProtocol(p) {
    const pro = S.isPro();
    const photos = {};
    if (pro) for (const r of p.raeume) photos[r.id] = (await Promise.all((r.fotos || []).map((f) => S.idb.get(f).catch(() => null)))).filter(Boolean);
    const mangel = [];
    p.raeume.forEach((r) => r.items.forEach((i) => { if (i.z === "mangel") mangel.push(`${r.name}: ${i.name}${i.notiz ? " – " + i.notiz : ""}`); }));
    const html = `
      <h1>Wohnungsübergabeprotokoll – ${p.typ === "einzug" ? "Einzug" : "Auszug"}</h1>
      <div class="meta">
        <div><b>Wohnung:</b> ${esc(p.objekt.adresse)}${p.objekt.lage ? ", " + esc(p.objekt.lage) : ""}</div>
        <div><b>Datum:</b> ${dateDE(p.datum)}${p.uhrzeit ? ", " + esc(p.uhrzeit) + " Uhr" : ""}</div>
        <div><b>Vermieter:</b> ${esc(p.vermieter.name)}</div>
        <div><b>Mieter:</b> ${esc(p.mieter.name)}</div>
        ${p.anwesend ? `<div><b>Weitere Anwesende:</b> ${esc(p.anwesend)}</div>` : ""}
        ${p.typ === "auszug" && p.mieter.adresse ? `<div><b>Neue Anschrift Mieter:</b> ${esc(p.mieter.adresse)}</div>` : ""}
      </div>
      ${mangel.length ? `<h2>Zusammenfassung: ${mangel.length} ${mangel.length === 1 ? "festgestellter Mangel" : "festgestellte Mängel"}</h2><ol style="margin:0;padding-left:18px">${mangel.map((m) => `<li>${esc(m)}</li>`).join("")}</ol>` : `<p><b>Es wurden keine Mängel festgestellt.</b></p>`}
      <h2>Zählerstände</h2>
      <table class="table"><thead><tr><th>Zähler</th><th>Zählernummer</th><th class="num">Stand</th></tr></thead><tbody>
        ${p.zaehler.filter((z) => z.art || z.stand).map((z) => `<tr><td>${esc(z.art)}</td><td>${esc(z.nr)}</td><td class="num">${esc(z.stand)}</td></tr>`).join("")}
      </tbody></table>
      <h2>Schlüssel</h2>
      <table class="table"><thead><tr><th>Schlüssel</th><th class="num">Anzahl</th></tr></thead><tbody>
        ${p.schluessel.filter((k) => k.art).map((k) => `<tr><td>${esc(k.art)}</td><td class="num">${esc(k.anzahl)}</td></tr>`).join("")}
      </tbody></table>
      ${p.raeume.map((r) => `<div class="avoid-break"><h2>${esc(r.name)}</h2>
        <table class="table"><tbody>${r.items.map((i) => `<tr><td style="width:38%">${esc(i.name)}</td><td class="st-${i.z}" style="width:22%">${STATES[i.z]}</td><td>${esc(i.notiz)}</td></tr>`).join("")}</tbody></table>
        ${photos[r.id] && photos[r.id].length ? `<div class="photo-grid">${photos[r.id].map((u) => `<img src="${u}" />`).join("")}</div>` : ""}
      </div>`).join("")}
      ${p.sonstiges ? `<h2>Weitere Feststellungen</h2><p style="white-space:pre-wrap">${esc(p.sonstiges)}</p>` : ""}
      ${p.vereinbarungen ? `<h2>Vereinbarungen</h2><p style="white-space:pre-wrap">${esc(p.vereinbarungen)}</p>` : ""}
      ${p.kaution && p.typ === "auszug" ? `<h2>Kaution</h2><p>${esc(p.kaution)}</p>` : ""}
      <div class="avoid-break">
        <p style="margin-top:22px;font-size:9.5pt">Die Unterzeichnenden bestätigen, dass das Protokoll den Zustand der Wohnung am Übergabetag zutreffend wiedergibt. Jede Partei erhält eine Ausfertigung.</p>
        <div class="sig">
          <div>${p.sig.vermieter ? `<img src="${p.sig.vermieter}" />` : "<br><br>"}Ort, Datum, Unterschrift Vermieter</div>
          <div>${p.sig.mieter ? `<img src="${p.sig.mieter}" />` : "<br><br>"}Ort, Datum, Unterschrift Mieter</div>
        </div>
      </div>`;
    S.printDoc(html, { watermark: !pro, title: `Übergabeprotokoll ${p.typ} ${dateDE(p.datum)}` });
  }

  $("#btn-new").onclick = () => { state.currentId = null; if (!S.isPro() && state.list.length >= FREE_MAX) return create("einzug"); render(); };
  $("#btn-backup").onclick = async () => {
    // Fotos mit ins Backup packen
    const files = {};
    for (const p of state.list) for (const r of p.raeume) for (const f of r.fotos || []) files[f] = await S.idb.get(f).catch(() => null);
    S.exportBackup(APP, { state, files });
  };
  $("#btn-restore").onclick = () => S.importBackup(APP, async (data) => {
    if (data.files) for (const [k, v] of Object.entries(data.files)) if (v) await S.idb.put(k, v);
    state = data.state || data; save(); render();
  });

  if (!state.currentId && state.list.length) state.currentId = state.list[0].id;
  render();
})();
