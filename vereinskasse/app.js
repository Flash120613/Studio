/* Vereinskasse – Kassenbuch, Kassenbericht, Sphären, Zuwendungsbestätigungen */
(function () {
  "use strict";
  const S = window.Studio;
  const { $, $$, esc, eur, num, round2, dateDE, uid } = S;
  const APP = "vereinskasse";
  const FREE_MAX_PER_YEAR = 50;
  const WGB_LIMIT = 50000; // Besteuerungsgrenze § 64 Abs. 3 AO (seit 2025)
  const db = S.store(APP);

  const SPH = { ideell: "Ideeller Bereich", vv: "Vermögensverwaltung", zb: "Zweckbetrieb", wgb: "Wirtschaftl. Geschäftsbetrieb" };
  const DEFAULT_KATS = [
    { id: "beitrag", name: "Mitgliedsbeiträge", typ: "ein", sph: "ideell" },
    { id: "spende", name: "Geldspenden", typ: "ein", sph: "ideell", spende: true },
    { id: "zuschuss", name: "Zuschüsse (Stadt, Verband)", typ: "ein", sph: "ideell" },
    { id: "zinsen", name: "Zinsen", typ: "ein", sph: "vv" },
    { id: "vermietung", name: "Vermietung / Verpachtung", typ: "ein", sph: "vv" },
    { id: "kurse", name: "Kurs- & Teilnahmegebühren", typ: "ein", sph: "zb" },
    { id: "verkauf", name: "Verkauf Speisen & Getränke", typ: "ein", sph: "wgb" },
    { id: "sponsoring", name: "Werbung / Sponsoring", typ: "ein", sph: "wgb" },
    { id: "sonst-ein", name: "Sonstige Einnahmen", typ: "ein", sph: "ideell" },
    { id: "uebungsleiter", name: "Übungsleiter / Aufwandsentschädigung", typ: "aus", sph: "ideell" },
    { id: "material", name: "Material & Ausstattung", typ: "aus", sph: "ideell" },
    { id: "miete", name: "Miete Hallen / Räume", typ: "aus", sph: "ideell" },
    { id: "verband", name: "Verbandsbeiträge", typ: "aus", sph: "ideell" },
    { id: "versicherung", name: "Versicherungen", typ: "aus", sph: "ideell" },
    { id: "bank", name: "Kontoführung & Bankgebühren", typ: "aus", sph: "ideell" },
    { id: "veranstaltung", name: "Veranstaltungen & Feiern", typ: "aus", sph: "ideell" },
    { id: "einkauf", name: "Einkauf Speisen & Getränke (Verkauf)", typ: "aus", sph: "wgb" },
    { id: "kursaus", name: "Kosten Kurse", typ: "aus", sph: "zb" },
    { id: "sonst-aus", name: "Sonstige Ausgaben", typ: "aus", sph: "ideell" }
  ];

  S.init({
    appId: APP, root: "..", title: "Vereinskasse",
    features: ["Unbegrenzt viele Buchungen", "Kassenbericht ohne Wasserzeichen", "Auswertung nach den 4 Sphären", "Zuwendungsbestätigungen mit einem Klick", "CSV-Export für Steuerberater"],
    onProChange: () => render()
  });

  const year0 = new Date().getFullYear();
  let state = db.load({
    verein: { name: "", adresse: "", ort: "", vorsitz: "", kassenwart: "", finanzamt: "", stnr: "", bescheidArt: "freistellung", bescheidDatum: "", veranlagung: "", zweck: "" },
    konten: [{ id: "bar", name: "Barkasse", anfang: "", stichtag: `${year0}-01-01` }, { id: "bank", name: "Girokonto", anfang: "", stichtag: `${year0}-01-01` }],
    kats: DEFAULT_KATS, buchungen: [], year: year0, tab: "buchen"
  });
  let form = freshForm();
  let editId = null;
  let search = "";
  const save = () => db.save(state);
  const kat = (id) => state.kats.find((k) => k.id === id);
  const konto = (id) => state.konten.find((k) => k.id === id);

  function freshForm(typ = "ein") {
    return { typ, datum: S.todayISO(), beleg: "", text: "", kat: typ === "ein" ? "beitrag" : "material", konto: (state && state.konten[0]?.id) || "bar", ziel: "", betrag: "", spenderName: "", spenderAdresse: "" };
  }

  /* ---------- Berechnungen ---------- */
  const inYear = (b, y) => b.datum && b.datum.slice(0, 4) === String(y);
  function yearBookings(y = state.year) { return state.buchungen.filter((b) => inYear(b, y)).sort((a, b) => (a.datum + a.beleg).localeCompare(b.datum + b.beleg)); }
  function delta(b, kid) {
    const v = num(b.betrag);
    if (b.typ === "ein") return b.konto === kid ? v : 0;
    if (b.typ === "aus") return b.konto === kid ? -v : 0;
    if (b.typ === "um") return (b.konto === kid ? -v : 0) + (b.ziel === kid ? v : 0);
    return 0;
  }
  function balanceAt(kid, isoExclusive) {
    const k = konto(kid); if (!k) return 0;
    let s = num(k.anfang);
    for (const b of state.buchungen) if (b.datum >= (k.stichtag || "0000") && b.datum < isoExclusive) s += delta(b, kid);
    return round2(s);
  }
  function stats(y = state.year) {
    const bs = yearBookings(y);
    const start = `${y}-01-01`, end = `${+y + 1}-01-01`;
    const konten = state.konten.map((k) => ({ ...k, start: balanceAt(k.id, start), end: balanceAt(k.id, end) }));
    const ein = bs.filter((b) => b.typ === "ein").reduce((s, b) => s + num(b.betrag), 0);
    const aus = bs.filter((b) => b.typ === "aus").reduce((s, b) => s + num(b.betrag), 0);
    const byKat = {};
    bs.filter((b) => b.typ !== "um").forEach((b) => { byKat[b.kat] = (byKat[b.kat] || 0) + num(b.betrag); });
    const sph = {}; Object.keys(SPH).forEach((s) => (sph[s] = { ein: 0, aus: 0 }));
    bs.filter((b) => b.typ !== "um").forEach((b) => { const k = kat(b.kat); const s = (k && k.sph) || "ideell"; sph[s][b.typ] += num(b.betrag); });
    return { bs, konten, ein: round2(ein), aus: round2(aus), start: round2(konten.reduce((s, k) => s + k.start, 0)), end: round2(konten.reduce((s, k) => s + k.end, 0)), byKat, sph };
  }
  function nextBeleg() {
    const y = (form.datum || S.todayISO()).slice(0, 4);
    const nums = state.buchungen.filter((b) => inYear(b, y)).map((b) => parseInt(String(b.beleg).replace(/\D/g, ""), 10)).filter(Number.isFinite);
    return String((nums.length ? Math.max(...nums) : 0) + 1);
  }
  const years = () => { const ys = new Set(state.buchungen.map((b) => +b.datum.slice(0, 4))); ys.add(year0); ys.add(+state.year); return [...ys].sort((a, b) => b - a); };

  /* ---------- Render ---------- */
  function render() {
    const ed = $("#editor");
    const st = stats();
    const pro = S.isPro();
    const countYear = yearBookings().length;
    ed.innerHTML = `
      <div class="row-between mb-2">
        <div class="row"><h2 class="mb-0">${esc(state.verein.name || "Unsere Vereinskasse")}</h2>
          <select id="year" style="width:auto">${years().map((y) => `<option ${+y === +state.year ? "selected" : ""}>${y}</option>`).join("")}</select></div>
        <div class="row">
          <button class="btn btn-sm" id="b-backup">⬇ Backup</button><button class="btn btn-sm" id="b-restore">⬆ Laden</button>
          ${state.buchungen.length ? "" : `<button class="btn btn-sm" id="b-example">Beispiel</button>`}
        </div>
      </div>
      <div class="grid grid-4 mb-2">
        <div class="stat"><div class="stat-label">Bestand 1.1.${state.year}</div><div class="stat-value">${eur(st.start)}</div></div>
        <div class="stat pos"><div class="stat-label">Einnahmen</div><div class="stat-value">${eur(st.ein)}</div></div>
        <div class="stat neg"><div class="stat-label">Ausgaben</div><div class="stat-value">${eur(st.aus)}</div></div>
        <div class="stat"><div class="stat-label">Aktueller Bestand</div><div class="stat-value">${eur(st.end)}</div><div class="muted" style="font-size:.8rem">${st.konten.map((k) => `${esc(k.name)}: ${eur(k.end)}`).join(" · ")}</div></div>
      </div>
      ${!pro ? `<div class="limit-bar mb-2"><span>${countYear} von ${FREE_MAX_PER_YEAR} kostenlosen Buchungen in ${state.year}</span><span class="meter"><span style="width:${Math.min(100, countYear / FREE_MAX_PER_YEAR * 100)}%"></span></span><button class="btn btn-sm" data-open-paywall-local>Unbegrenzt mit Pro</button></div>` : ""}
      <div class="tabs">
        <button data-tab="buchen">Kassenbuch</button>
        <button data-tab="bericht">Kassenbericht & Auswertung</button>
        <button data-tab="spenden">Spendenbescheinigungen ${pro ? "" : '<span class="badge badge-pro">PRO</span>'}</button>
        <button data-tab="einstellungen">Verein & Konten</button>
      </div>
      <section class="tab-panel" data-panel="buchen">${panelBuchen(st)}</section>
      <section class="tab-panel" data-panel="bericht">${panelBericht(st)}</section>
      <section class="tab-panel" data-panel="spenden">${panelSpenden()}</section>
      <section class="tab-panel" data-panel="einstellungen">${panelSettings()}</section>`;
    const show = S.tabs(ed, (n) => { state.tab = n; save(); });
    show(state.tab || "buchen");
    bindAll(ed);
  }

  function katOptions(typ, sel) {
    return state.kats.filter((k) => k.typ === typ).map((k) => `<option value="${k.id}" ${k.id === sel ? "selected" : ""}>${esc(k.name)}</option>`).join("");
  }
  function kontoOptions(sel, exclude) {
    return state.konten.filter((k) => k.id !== exclude).map((k) => `<option value="${k.id}" ${k.id === sel ? "selected" : ""}>${esc(k.name)}</option>`).join("");
  }

  function panelBuchen(st) {
    const f = form;
    if (!f.beleg) f.beleg = nextBeleg();
    const isSpende = f.typ === "ein" && kat(f.kat)?.spende;
    const q = search.trim().toLowerCase();
    const rows = st.bs.filter((b) => !q || `${b.text} ${b.beleg} ${kat(b.kat)?.name || ""} ${b.spenderName || ""}`.toLowerCase().includes(q)).reverse();
    return `
      <form id="quick" class="card" style="box-shadow:none;background:var(--surface-2)">
        <div class="row-between mb-2">
          <span class="typ-toggle">${[["ein", "+ Einnahme"], ["aus", "− Ausgabe"], ["um", "⇄ Umbuchung"]].map(([t, l]) => `<button type="button" data-typ="${t}" class="${f.typ === t ? "on" : ""}">${l}</button>`).join("")}</span>
          ${editId ? `<span class="badge badge-warn">Buchung ${esc(f.beleg)} wird bearbeitet</span>` : ""}
        </div>
        <div class="quick">
          <div class="field"><label>Datum</label><input type="date" name="datum" value="${esc(f.datum)}" required /></div>
          <div class="field"><label>Beleg-Nr.</label><input name="beleg" value="${esc(f.beleg)}" /></div>
          <div class="field wide"><label>Buchungstext</label><input name="text" value="${esc(f.text)}" placeholder="${f.typ === "um" ? "z. B. Bareinzahlung auf Bank" : "z. B. Beitrag Max Muster 2026"}" required /></div>
          ${f.typ === "um"
            ? `<div class="field"><label>Von Konto</label><select name="konto">${kontoOptions(f.konto)}</select></div><div class="field"><label>Auf Konto</label><select name="ziel">${kontoOptions(f.ziel, f.konto)}</select></div>`
            : `<div class="field"><label>Kategorie</label><select name="kat">${katOptions(f.typ, f.kat)}</select></div><div class="field"><label>Konto</label><select name="konto">${kontoOptions(f.konto)}</select></div>`}
          <div class="field"><label>Betrag (€)</label><input name="betrag" class="num" inputmode="decimal" value="${esc(f.betrag)}" required /></div>
          <div class="row" style="gap:6px"><button class="btn btn-primary" type="submit">${editId ? "Speichern" : "Buchen"}</button>${editId ? `<button class="btn" type="button" id="cancel-edit">✕</button>` : ""}</div>
        </div>
        ${isSpende ? `<div class="grid grid-2 mt-1"><div class="field"><label>Name des Spenders (für Spendenbescheinigung)</label><input name="spenderName" value="${esc(f.spenderName)}" /></div><div class="field"><label>Anschrift des Spenders</label><input name="spenderAdresse" value="${esc(f.spenderAdresse)}" /></div></div>` : ""}
      </form>
      <div class="row-between mt-2 mb-2">
        <input id="search" placeholder="🔍 Buchungen durchsuchen…" value="${esc(search)}" style="max-width:320px" />
        <button class="btn btn-sm" id="csv">CSV-Export ${S.isPro() ? "" : '<span class="badge badge-pro">PRO</span>'}</button>
      </div>
      ${rows.length ? `<div class="table-wrap"><table class="table">
        <thead><tr><th>Datum</th><th>Beleg</th><th>Text</th><th>Kategorie</th><th>Konto</th><th class="num">Einnahme</th><th class="num">Ausgabe</th><th></th></tr></thead>
        <tbody>${rows.map((b) => `<tr class="${b.id === editId ? "editing" : ""}">
          <td class="nowrap">${dateDE(b.datum)}</td><td>${esc(b.beleg)}</td>
          <td>${esc(b.text)}${b.spenderName ? `<br><small class="muted">Spender: ${esc(b.spenderName)}</small>` : ""}</td>
          <td>${b.typ === "um" ? "<i>Umbuchung</i>" : esc(kat(b.kat)?.name || "–")}</td>
          <td>${esc(konto(b.konto)?.name || "")}${b.typ === "um" ? " → " + esc(konto(b.ziel)?.name || "") : ""}</td>
          <td class="num ein">${b.typ === "ein" ? eur(num(b.betrag)) : b.typ === "um" ? `<span class="muted">${eur(num(b.betrag))}</span>` : ""}</td>
          <td class="num aus">${b.typ === "aus" ? eur(num(b.betrag)) : ""}</td>
          <td class="nowrap"><button class="icon-btn" title="Bearbeiten" data-edit="${b.id}" style="color:var(--muted)">✎</button><button class="icon-btn" title="Löschen" data-delb="${b.id}">🗑</button></td>
        </tr>`).join("")}</tbody></table></div>`
        : `<div class="empty"><div class="big">📒</div>${q ? "Keine Treffer." : `Noch keine Buchungen in ${state.year}. Trag oben die erste ein. Tipp: Datum, Text, Betrag, dann <kbd>Enter</kbd>.`}</div>`}`;
  }

  function panelBericht(st) {
    const pro = S.isPro();
    const katRows = (typ) => Object.entries(st.byKat).filter(([id]) => kat(id)?.typ === typ).sort((a, b) => b[1] - a[1]);
    const wgb = st.sph.wgb.ein;
    return `
      <div class="grid grid-2">
        <div>
          <h3>Einnahmen nach Kategorie</h3>
          <div class="table-wrap"><table class="table"><tbody>${katRows("ein").map(([id, v]) => `<tr><td>${esc(kat(id)?.name)}</td><td class="num">${eur(v)}</td></tr>`).join("") || `<tr><td class="muted">–</td><td></td></tr>`}</tbody><tfoot><tr><td>Summe</td><td class="num">${eur(st.ein)}</td></tr></tfoot></table></div>
        </div>
        <div>
          <h3>Ausgaben nach Kategorie</h3>
          <div class="table-wrap"><table class="table"><tbody>${katRows("aus").map(([id, v]) => `<tr><td>${esc(kat(id)?.name)}</td><td class="num">${eur(v)}</td></tr>`).join("") || `<tr><td class="muted">–</td><td></td></tr>`}</tbody><tfoot><tr><td>Summe</td><td class="num">${eur(st.aus)}</td></tr></tfoot></table></div>
        </div>
      </div>
      <h3 class="mt-3">Auswertung nach Sphären ${pro ? "" : '<span class="badge badge-pro">PRO</span>'}</h3>
      ${pro ? `<div class="table-wrap"><table class="table"><thead><tr><th>Sphäre</th><th class="num">Einnahmen</th><th class="num">Ausgaben</th><th class="num">Ergebnis</th></tr></thead><tbody>
        ${Object.entries(SPH).map(([k, l]) => `<tr><td>${l}</td><td class="num">${eur(st.sph[k].ein)}</td><td class="num">${eur(st.sph[k].aus)}</td><td class="num"><b>${eur(st.sph[k].ein - st.sph[k].aus)}</b></td></tr>`).join("")}
      </tbody></table></div>
      <div class="alert ${wgb > WGB_LIMIT ? "alert-bad" : wgb > WGB_LIMIT * 0.8 ? "alert-warn" : "alert-ok"} mt-1">
        <strong>Wirtschaftlicher Geschäftsbetrieb: ${eur(wgb)} von ${eur(WGB_LIMIT)} Einnahmen</strong>
        ${wgb > WGB_LIMIT ? "Die Besteuerungsgrenze (§ 64 Abs. 3 AO) ist überschritten. Es können Körperschaft- und Gewerbesteuer anfallen. Bitte sprich mit einem Steuerberater." : wgb > WGB_LIMIT * 0.8 ? "Du näherst dich der Besteuerungsgrenze. Behalte die Einnahmen im Auge." : "Deutlich unter der Besteuerungsgrenze: keine Körperschaft- oder Gewerbesteuer auf den Geschäftsbetrieb."}
      </div>` : `<div class="alert alert-info">Gemeinnützige Vereine müssen ihre Finanzen nach ideellem Bereich, Vermögensverwaltung, Zweckbetrieb und wirtschaftlichem Geschäftsbetrieb trennen. Pro rechnet das automatisch aus und warnt dich vor der Besteuerungsgrenze. <a href="#" data-open-paywall-local>Freischalten</a></div>`}
      <div class="row mt-3">
        <button class="btn btn-primary" id="print-bericht">Kassenbericht ${state.year} drucken / PDF</button>
        <button class="btn" id="print-journal">Kassenbuch drucken</button>
      </div>`;
  }

  function panelSpenden() {
    if (!S.isPro()) return `<div class="empty"><div class="big">🧾</div><h3>Zuwendungsbestätigungen mit einem Klick</h3><p>Aus jeder Spendenbuchung eine Spendenquittung nach amtlichem Muster erstellen, als Einzel- oder Sammelbestätigung für das ganze Jahr. Kein Abtippen mehr.</p><button class="btn btn-primary" data-open-paywall-local>Mit Pro freischalten</button></div>`;
    const v = state.verein;
    const missing = !v.name || !v.finanzamt || !v.bescheidDatum || !v.zweck;
    const sp = yearBookings().filter((b) => b.typ === "ein" && kat(b.kat)?.spende);
    const byName = {};
    sp.forEach((b) => { const n = (b.spenderName || "").trim(); if (!n) return; (byName[n] = byName[n] || { name: n, adresse: b.spenderAdresse, items: [] }).items.push(b); if (b.spenderAdresse) byName[n].adresse = b.spenderAdresse; });
    return `
      ${missing ? `<div class="alert alert-warn mb-2"><strong>Vereinsdaten unvollständig</strong>Für Bestätigungen brauchst du Vereinsname, Finanzamt, Datum des Freistellungs-/Feststellungsbescheids und den steuerbegünstigten Zweck. <a href="#" data-goto-settings>Jetzt eintragen</a></div>` : ""}
      <h3>Sammelbestätigungen ${state.year} (je Spender)</h3>
      ${Object.keys(byName).length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Spender</th><th class="num">Anzahl</th><th class="num">Summe</th><th></th></tr></thead><tbody>
        ${Object.values(byName).map((g, i) => `<tr><td>${esc(g.name)}<br><small class="muted">${esc(g.adresse || "Anschrift fehlt")}</small></td><td class="num">${g.items.length}</td><td class="num">${eur(g.items.reduce((s, b) => s + num(b.betrag), 0))}</td><td><button class="btn btn-sm" data-sammel="${i}">Bestätigung</button></td></tr>`).join("")}
      </tbody></table></div>` : `<p class="muted">Noch keine Spenden mit Spendername in ${state.year}. Buche eine Einnahme mit der Kategorie „Geldspenden“ und trage den Spender ein.</p>`}
      <h3 class="mt-3">Einzelne Spenden</h3>
      ${sp.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Datum</th><th>Spender</th><th class="num">Betrag</th><th></th></tr></thead><tbody>
        ${sp.map((b) => `<tr><td>${dateDE(b.datum)}</td><td>${esc(b.spenderName || "– (Name fehlt)")}</td><td class="num">${eur(num(b.betrag))}</td><td><button class="btn btn-sm" data-einzel="${b.id}" ${b.spenderName ? "" : "disabled"}>Bestätigung</button></td></tr>`).join("")}
      </tbody></table></div>` : `<p class="muted">Keine Spenden in ${state.year}.</p>`}
      <p class="muted mt-2" style="font-size:.85rem">Bis 300 € pro Spende reicht dem Finanzamt meist der Kontoauszug (vereinfachter Nachweis). Darüber braucht der Spender eine Zuwendungsbestätigung.</p>`;
  }

  function panelSettings() {
    const v = state.verein;
    const i = (k, ph = "", attrs = "") => `<input data-bind="verein.${k}" value="${esc(v[k] ?? "")}" placeholder="${esc(ph)}" ${attrs} />`;
    return `
      <div class="grid grid-2">
        <div class="field"><label>Name des Vereins</label>${i("name", "z. B. TSV Musterdorf 1921 e. V.")}</div>
        <div class="field"><label>Anschrift</label>${i("adresse", "Straße, PLZ Ort")}</div>
        <div class="field"><label>Ort (für Unterschriften)</label>${i("ort", "Musterdorf")}</div>
        <div class="field"><label>Kassenwart/in</label>${i("kassenwart")}</div>
        <div class="field"><label>Vorsitzende/r</label>${i("vorsitz")}</div>
      </div>
      <h3 class="mt-3">Gemeinnützigkeit (für Spendenbescheinigungen)</h3>
      <div class="grid grid-2">
        <div class="field"><label>Finanzamt</label>${i("finanzamt", "z. B. Finanzamt Kassel")}</div>
        <div class="field"><label>Steuernummer</label>${i("stnr")}</div>
        <div class="field"><label>Art des Bescheids</label><select data-bind="verein.bescheidArt"><option value="freistellung" ${v.bescheidArt === "freistellung" ? "selected" : ""}>Freistellungsbescheid / Anlage zum KSt-Bescheid</option><option value="feststellung" ${v.bescheidArt === "feststellung" ? "selected" : ""}>Feststellungsbescheid nach § 60a AO</option></select></div>
        <div class="field"><label>Datum des Bescheids</label>${i("bescheidDatum", "", 'type="date"')}</div>
        <div class="field"><label>Veranlagungszeitraum (nur Freistellungsbescheid)</label>${i("veranlagung", "z. B. 2022 bis 2024")}</div>
        <div class="field"><label>Steuerbegünstigter Zweck</label>${i("zweck", "z. B. Förderung des Sports")}</div>
      </div>
      <h3 class="mt-3">Konten</h3>
      <div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th class="num">Anfangsbestand (€)</th><th>zum Stichtag</th><th></th></tr></thead><tbody>
        ${state.konten.map((k, ki) => `<tr><td><input data-bind="konten.${ki}.name" value="${esc(k.name)}" /></td><td style="width:170px"><input data-bind="konten.${ki}.anfang" class="num" inputmode="decimal" value="${esc(k.anfang)}" /></td><td style="width:170px"><input type="date" data-bind="konten.${ki}.stichtag" value="${esc(k.stichtag)}" /></td><td><button class="icon-btn" data-delkonto="${ki}">✕</button></td></tr>`).join("")}
      </tbody></table></div>
      <button class="btn btn-sm mt-1" id="add-konto">+ Konto</button>
      <h3 class="mt-3">Kategorien</h3>
      <div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Art</th><th>Sphäre</th><th></th></tr></thead><tbody>
        ${state.kats.map((k, ki) => `<tr><td><input data-bind="kats.${ki}.name" value="${esc(k.name)}" /></td><td>${k.typ === "ein" ? "Einnahme" : "Ausgabe"}</td>
          <td><select data-bind="kats.${ki}.sph">${Object.entries(SPH).map(([s, l]) => `<option value="${s}" ${k.sph === s ? "selected" : ""}>${l}</option>`).join("")}</select></td>
          <td>${state.buchungen.some((b) => b.kat === k.id) ? "" : `<button class="icon-btn" data-delkat="${ki}">✕</button>`}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="row mt-1"><button class="btn btn-sm" data-addkat="ein">+ Einnahme-Kategorie</button><button class="btn btn-sm" data-addkat="aus">+ Ausgabe-Kategorie</button></div>
      <div class="row mt-3"><button class="btn btn-danger btn-sm" id="reset">Alle Daten löschen</button></div>`;
  }

  /* ---------- Events ---------- */
  function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }

  function bindAll(ed) {
    $("#year", ed).onchange = (e) => { state.year = +e.target.value; save(); rerender(); };
    $("#b-backup", ed).onclick = () => S.exportBackup(APP, state);
    $("#b-restore", ed).onclick = () => S.importBackup(APP, (d) => { state = d; save(); render(); });
    const ex = $("#b-example", ed); if (ex) ex.onclick = loadExample;
    $$("[data-open-paywall-local]", ed).forEach((b) => (b.onclick = (e) => { e.preventDefault(); S.openPaywall(); }));

    // Buchungsformular
    const qf = $("#quick", ed);
    const readForm = () => { const fd = new FormData(qf); for (const [k, v] of fd.entries()) form[k] = v; };
    $$(".typ-toggle button", qf).forEach((b) => (b.onclick = () => {
      readForm(); form.typ = b.dataset.typ;
      if (form.typ !== "um" && kat(form.kat)?.typ !== form.typ) form.kat = state.kats.find((k) => k.typ === form.typ)?.id;
      if (form.typ === "um" && (!form.ziel || form.ziel === form.konto)) form.ziel = state.konten.find((k) => k.id !== form.konto)?.id || "";
      rerender();
    }));
    qf.addEventListener("change", (e) => {
      readForm();
      if (["kat", "konto", "datum"].includes(e.target.name)) { if (e.target.name === "datum" && !editId) form.beleg = ""; rerender(); }
    });
    qf.addEventListener("input", readForm);
    qf.onsubmit = (e) => {
      e.preventDefault(); readForm();
      if (!num(form.betrag)) return S.toast("Bitte einen Betrag eingeben");
      if (form.typ === "um" && (!form.ziel || form.ziel === form.konto)) return S.toast("Bitte zwei verschiedene Konten wählen");
      const y = form.datum.slice(0, 4);
      if (!editId && !S.isPro() && state.buchungen.filter((b) => inYear(b, y)).length >= FREE_MAX_PER_YEAR) return S.openPaywall(`Die kostenlose Version umfasst ${FREE_MAX_PER_YEAR} Buchungen pro Jahr. Mit Pro buchst du unbegrenzt.`);
      const rec = { id: editId || uid(), typ: form.typ, datum: form.datum, beleg: form.beleg, text: form.text.trim(), kat: form.typ === "um" ? "" : form.kat, konto: form.konto, ziel: form.typ === "um" ? form.ziel : "", betrag: form.betrag, spenderName: form.spenderName || "", spenderAdresse: form.spenderAdresse || "" };
      if (editId) state.buchungen = state.buchungen.map((b) => (b.id === editId ? rec : b));
      else state.buchungen.push(rec);
      if (+y !== +state.year) state.year = +y;
      const keepTyp = form.typ, keepKonto = form.konto, keepKat = form.kat, keepDatum = form.datum;
      editId = null; form = freshForm(keepTyp); form.konto = keepKonto; form.kat = keepKat; form.datum = keepDatum;
      save(); rerender();
      S.toast("Gebucht ✓");
      setTimeout(() => { const t = $('#quick [name="text"]'); if (t) t.focus(); }, 20);
    };
    const ce = $("#cancel-edit", ed); if (ce) ce.onclick = () => { editId = null; form = freshForm(form.typ); rerender(); };
    $$("[data-edit]", ed).forEach((b) => (b.onclick = () => {
      const r = state.buchungen.find((x) => x.id === b.dataset.edit); if (!r) return;
      editId = r.id; form = { ...freshForm(r.typ), ...r }; rerender(); window.scrollTo({ top: $("#quick").getBoundingClientRect().top + window.scrollY - 80, behavior: "smooth" });
    }));
    $$("[data-delb]", ed).forEach((b) => (b.onclick = async () => {
      if (!(await S.confirmDialog("Buchung löschen?"))) return;
      state.buchungen = state.buchungen.filter((x) => x.id !== b.dataset.delb); save(); rerender();
    }));
    const se = $("#search", ed);
    se.oninput = () => { search = se.value; const pos = se.selectionStart; rerender(); const n = $("#search"); n.focus(); n.setSelectionRange(pos, pos); };
    $("#csv", ed).onclick = () => { if (S.requirePro("Der CSV-Export ist Teil von Pro.")) exportCSV(); };

    // Bericht
    $("#print-bericht", ed).onclick = printBericht;
    $("#print-journal", ed).onclick = printJournal;

    // Spenden
    const gs = $("[data-goto-settings]", ed); if (gs) gs.onclick = (e) => { e.preventDefault(); state.tab = "einstellungen"; rerender(); };
    const sp = yearBookings().filter((b) => b.typ === "ein" && kat(b.kat)?.spende);
    const groups = {}; sp.forEach((b) => { const n = (b.spenderName || "").trim(); if (n) (groups[n] = groups[n] || []).push(b); });
    const gl = Object.values(groups);
    $$("[data-sammel]", ed).forEach((b) => (b.onclick = () => printZuwendung(gl[+b.dataset.sammel])));
    $$("[data-einzel]", ed).forEach((b) => (b.onclick = () => printZuwendung([state.buchungen.find((x) => x.id === b.dataset.einzel)])));

    // Einstellungen
    S.bind($('[data-panel="einstellungen"]', ed), state, { onInput: () => save(), onChange: () => save() });
    $("#add-konto", ed).onclick = () => { state.konten.push({ id: uid(), name: "Neues Konto", anfang: "", stichtag: `${state.year}-01-01` }); save(); rerender(); };
    $$("[data-delkonto]", ed).forEach((b) => (b.onclick = () => {
      const k = state.konten[+b.dataset.delkonto];
      if (state.buchungen.some((x) => x.konto === k.id || x.ziel === k.id)) return S.toast("Konto hat Buchungen und kann nicht gelöscht werden");
      if (state.konten.length <= 1) return S.toast("Mindestens ein Konto wird benötigt");
      state.konten.splice(+b.dataset.delkonto, 1); save(); rerender();
    }));
    $$("[data-addkat]", ed).forEach((b) => (b.onclick = () => { state.kats.push({ id: uid(), name: "Neue Kategorie", typ: b.dataset.addkat, sph: "ideell" }); save(); rerender(); }));
    $$("[data-delkat]", ed).forEach((b) => (b.onclick = () => { state.kats.splice(+b.dataset.delkat, 1); save(); rerender(); }));
    $("#reset", ed).onclick = async () => { if (await S.confirmDialog("Wirklich ALLE Buchungen und Einstellungen löschen? Speichere vorher ein Backup.")) { db.clear(); location.reload(); } };
  }

  function exportCSV() {
    const rows = [["Datum", "Beleg", "Text", "Art", "Kategorie", "Sphäre", "Konto", "Gegenkonto", "Einnahme", "Ausgabe", "Spender"]];
    yearBookings().forEach((b) => {
      const k = kat(b.kat);
      rows.push([dateDE(b.datum), b.beleg, b.text, { ein: "Einnahme", aus: "Ausgabe", um: "Umbuchung" }[b.typ], k?.name || "", k ? SPH[k.sph] : "", konto(b.konto)?.name || "", konto(b.ziel)?.name || "",
        b.typ === "ein" ? num(b.betrag).toFixed(2).replace(".", ",") : "", b.typ === "aus" ? num(b.betrag).toFixed(2).replace(".", ",") : "", b.spenderName || ""]);
    });
    S.download(`vereinskasse-${state.year}.csv`, S.toCSV(rows), "text/csv;charset=utf-8");
  }

  /* ---------- Druck ---------- */
  function printBericht() {
    const st = stats(); const pro = S.isPro(); const v = state.verein;
    const katRows = (typ) => Object.entries(st.byKat).filter(([id]) => kat(id)?.typ === typ).sort((a, b) => b[1] - a[1]);
    const html = `
      <h1>Kassenbericht ${state.year}</h1>
      <div>${esc(v.name || "")}${v.adresse ? " · " + esc(v.adresse) : ""}</div>
      <div class="muted" style="font-size:9pt">Berichtszeitraum 01.01.${state.year} – 31.12.${state.year} · erstellt am ${dateDE(S.todayISO())}</div>
      <h2>Übersicht</h2>
      <table class="table"><tbody>
        <tr><td>Kassenbestand am 01.01.${state.year}</td><td class="num">${eur(st.start)}</td></tr>
        <tr><td>+ Einnahmen</td><td class="num">${eur(st.ein)}</td></tr>
        <tr><td>− Ausgaben</td><td class="num">${eur(st.aus)}</td></tr>
      </tbody><tfoot><tr><td>Kassenbestand am 31.12.${state.year}</td><td class="num">${eur(st.end)}</td></tr></tfoot></table>
      <h2>Bestände je Konto</h2>
      <table class="table"><thead><tr><th>Konto</th><th class="num">01.01.</th><th class="num">31.12.</th></tr></thead><tbody>${st.konten.map((k) => `<tr><td>${esc(k.name)}</td><td class="num">${eur(k.start)}</td><td class="num">${eur(k.end)}</td></tr>`).join("")}</tbody></table>
      <h2>Einnahmen</h2>
      <table class="table"><tbody>${katRows("ein").map(([id, x]) => `<tr><td>${esc(kat(id)?.name)}</td><td class="num">${eur(x)}</td></tr>`).join("")}</tbody><tfoot><tr><td>Summe Einnahmen</td><td class="num">${eur(st.ein)}</td></tr></tfoot></table>
      <h2>Ausgaben</h2>
      <table class="table"><tbody>${katRows("aus").map(([id, x]) => `<tr><td>${esc(kat(id)?.name)}</td><td class="num">${eur(x)}</td></tr>`).join("")}</tbody><tfoot><tr><td>Summe Ausgaben</td><td class="num">${eur(st.aus)}</td></tr></tfoot></table>
      ${pro ? `<h2>Ergebnis nach Sphären</h2><table class="table"><thead><tr><th>Sphäre</th><th class="num">Einnahmen</th><th class="num">Ausgaben</th><th class="num">Ergebnis</th></tr></thead><tbody>${Object.entries(SPH).map(([k, l]) => `<tr><td>${l}</td><td class="num">${eur(st.sph[k].ein)}</td><td class="num">${eur(st.sph[k].aus)}</td><td class="num">${eur(st.sph[k].ein - st.sph[k].aus)}</td></tr>`).join("")}</tbody></table>` : ""}
      <p style="margin-top:18px">Jahresergebnis: <b>${eur(st.ein - st.aus)}</b> (${st.ein - st.aus >= 0 ? "Überschuss" : "Fehlbetrag"}). Grundlage sind ${st.bs.length} Buchungen mit fortlaufender Belegnummerierung.</p>
      <div class="sig avoid-break">
        <div>${esc(v.ort || "Ort")}, Datum · ${esc(v.kassenwart || "Kassenwart/in")}</div>
        <div>Geprüft: Kassenprüfer/in</div>
      </div>
      <div class="sig avoid-break" style="margin-top:30px"><div>Kassenprüfer/in</div><div></div></div>`;
    S.printDoc(html, { watermark: !pro, title: `Kassenbericht ${state.year}` });
  }

  function printJournal() {
    const st = stats(); const pro = S.isPro();
    let running = st.start;
    const html = `<h1>Kassenbuch ${state.year}</h1><div>${esc(state.verein.name || "")}</div>
      <table class="table mt-1"><thead><tr><th>Datum</th><th>Beleg</th><th>Text</th><th>Kategorie / Konto</th><th class="num">Einnahme</th><th class="num">Ausgabe</th><th class="num">Bestand</th></tr></thead><tbody>
      <tr><td>01.01.</td><td></td><td>Anfangsbestand</td><td></td><td></td><td></td><td class="num">${eur(st.start)}</td></tr>
      ${st.bs.map((b) => { if (b.typ === "ein") running += num(b.betrag); if (b.typ === "aus") running -= num(b.betrag); return `<tr><td>${dateDE(b.datum)}</td><td>${esc(b.beleg)}</td><td>${esc(b.text)}</td><td>${b.typ === "um" ? `Umbuchung ${esc(konto(b.konto)?.name)} → ${esc(konto(b.ziel)?.name)}` : `${esc(kat(b.kat)?.name)} / ${esc(konto(b.konto)?.name)}`}</td><td class="num">${b.typ === "ein" ? eur(num(b.betrag)) : ""}</td><td class="num">${b.typ === "aus" ? eur(num(b.betrag)) : ""}</td><td class="num">${eur(running)}</td></tr>`; }).join("")}
      </tbody><tfoot><tr><td colspan="4">Summen / Endbestand</td><td class="num">${eur(st.ein)}</td><td class="num">${eur(st.aus)}</td><td class="num">${eur(st.end)}</td></tr></tfoot></table>`;
    S.printDoc(html, { watermark: !pro, title: `Kassenbuch ${state.year}` });
  }

  /* Zahl in Worten (für Zuwendungsbestätigung) */
  function words(n) {
    const E = ["null", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun"];
    const T = ["zehn", "elf", "zwölf", "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn"];
    const Z = ["", "", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"];
    const u100 = (x) => x < 10 ? (x ? E[x] : "") : x < 20 ? T[x - 10] : (x % 10 ? E[x % 10] + "und" : "") + Z[Math.floor(x / 10)];
    const u1000 = (x) => (x >= 100 ? E[Math.floor(x / 100)] + "hundert" : "") + u100(x % 100);
    if (n === 0) return "null";
    let s = "";
    const mio = Math.floor(n / 1e6), th = Math.floor((n % 1e6) / 1000), r = n % 1000;
    if (mio) s += (mio === 1 ? "eine Million " : u1000(mio) + " Millionen ");
    if (th) s += u1000(th) + "tausend";
    s += u1000(r);
    if (r % 100 === 1) s += "s"; // "eins"
    return s.trim();
  }
  function eurWords(v) {
    const e = Math.floor(v + 1e-9), c = Math.round((v - e) * 100);
    return `${words(e)} Euro${c ? ` und ${words(c)} Cent` : ""}`;
  }

  function printZuwendung(items) {
    const v = state.verein;
    const total = round2(items.reduce((s, b) => s + num(b.betrag), 0));
    const sammel = items.length > 1;
    const first = items[0];
    const bescheid = v.bescheidArt === "feststellung"
      ? `<p>☒ Die Einhaltung der satzungsmäßigen Voraussetzungen nach den §§ 51, 59, 60 und 61 AO wurde vom Finanzamt ${esc(v.finanzamt)}, StNr. ${esc(v.stnr)}, mit Bescheid vom ${dateDE(v.bescheidDatum)} nach § 60a AO gesondert festgestellt. Wir fördern nach unserer Satzung ${esc(v.zweck)}.</p>`
      : `<p>☒ Wir sind wegen Förderung ${esc(v.zweck.replace(/^Förderung\s*/i, ""))} nach dem Freistellungsbescheid bzw. nach der Anlage zum Körperschaftsteuerbescheid des Finanzamtes ${esc(v.finanzamt)}, StNr. ${esc(v.stnr)}, vom ${dateDE(v.bescheidDatum)} für den letzten Veranlagungszeitraum ${esc(v.veranlagung)} nach § 5 Abs. 1 Nr. 9 des Körperschaftsteuergesetzes von der Körperschaftsteuer und nach § 3 Nr. 6 des Gewerbesteuergesetzes von der Gewerbesteuer befreit.</p>`;
    const html = `
      <div style="font-size:9pt">Aussteller (Bezeichnung und Anschrift der steuerbegünstigten Einrichtung):<br><b>${esc(v.name)}</b>, ${esc(v.adresse)}</div>
      <h1 style="font-size:13pt;margin-top:14px">${sammel ? "Sammelbestätigung" : "Bestätigung"} über Geldzuwendungen</h1>
      <div style="font-size:9pt">im Sinne des § 10b des Einkommensteuergesetzes an eine der in § 5 Abs. 1 Nr. 9 des Körperschaftsteuergesetzes bezeichneten Körperschaften, Personenvereinigungen oder Vermögensmassen</div>
      <table class="table mt-2"><tbody>
        <tr><td style="width:40%">Name und Anschrift des Zuwendenden</td><td>${esc(first.spenderName)}${first.spenderAdresse ? ", " + esc(first.spenderAdresse) : ""}</td></tr>
        <tr><td>${sammel ? "Gesamtbetrag der Zuwendung" : "Betrag der Zuwendung"} – in Ziffern –</td><td><b>${eur(total)}</b></td></tr>
        <tr><td>– in Buchstaben –</td><td>${eurWords(total)}</td></tr>
        <tr><td>${sammel ? "Zeitraum der Sammelbestätigung" : "Tag der Zuwendung"}</td><td>${sammel ? `${dateDE(items[0].datum)} – ${dateDE(items[items.length - 1].datum)}` : dateDE(first.datum)}</td></tr>
      </tbody></table>
      ${sammel ? "" : `<p>Es handelt sich um den Verzicht auf Erstattung von Aufwendungen: Ja ☐ Nein ☒</p>`}
      ${bescheid}
      <p>Es wird bestätigt, dass die Zuwendung nur zur Förderung ${esc(v.zweck.replace(/^Förderung\s*/i, ""))} verwendet wird.</p>
      ${sammel ? `<p>Es wird bestätigt, dass über die in der Gesamtsumme enthaltenen Zuwendungen keine weiteren Bestätigungen, weder formelle Zuwendungsbestätigungen noch Beitragsquittungen oder ähnliches ausgestellt wurden und werden.</p>
      <p>Ob es sich um den Verzicht auf Erstattung von Aufwendungen handelt, ist der Anlage zur Sammelbestätigung zu entnehmen.</p>` : ""}
      <div class="sig" style="grid-template-columns:1fr"><div>${esc(v.ort || "")}, ${dateDE(S.todayISO())} – Unterschrift des Zuwendungsempfängers${v.vorsitz ? ` (${esc(v.vorsitz)})` : ""}</div></div>
      <p style="font-size:8pt;margin-top:18px"><b>Hinweis:</b> Wer vorsätzlich oder grob fahrlässig eine unrichtige Zuwendungsbestätigung erstellt oder veranlasst, dass Zuwendungen nicht zu den in der Zuwendungsbestätigung angegebenen steuerbegünstigten Zwecken verwendet werden, haftet für die entgangene Steuer (§ 10b Abs. 4 EStG, § 9 Abs. 3 KStG, § 9 Nr. 5 GewStG). Diese Bestätigung wird nicht als Nachweis für die steuerliche Berücksichtigung der Zuwendung anerkannt, wenn das Datum des Freistellungsbescheides länger als 5 Jahre bzw. das Datum der Feststellung der Einhaltung der satzungsmäßigen Voraussetzungen nach § 60a Abs. 1 AO länger als 3 Jahre seit Ausstellung des Bescheides zurückliegt (§ 63 Abs. 5 AO).</p>
      ${sammel ? `<div style="break-before:page"><h2>Anlage zur Sammelbestätigung</h2>
        <table class="table"><thead><tr><th>Datum der Zuwendung</th><th>Art der Zuwendung</th><th>Verzicht auf Erstattung von Aufwendungen (ja/nein)</th><th class="num">Betrag</th></tr></thead><tbody>
        ${items.map((b) => `<tr><td>${dateDE(b.datum)}</td><td>Geldzuwendung</td><td>nein</td><td class="num">${eur(num(b.betrag))}</td></tr>`).join("")}
        </tbody><tfoot><tr><td colspan="3">Gesamtsumme</td><td class="num">${eur(total)}</td></tr></tfoot></table></div>` : ""}`;
    S.printDoc(html, { title: `Zuwendungsbestaetigung ${first.spenderName}` });
  }

  function loadExample() {
    const y = state.year;
    state.verein = { ...state.verein, name: "TSV Musterdorf 1921 e. V.", adresse: "Sportplatzweg 1, 12345 Musterdorf", ort: "Musterdorf", kassenwart: "Petra Kasse", vorsitz: "Thomas Vorstand", finanzamt: "Finanzamt Musterstadt", stnr: "12/345/67890", bescheidDatum: `${y - 1}-05-10`, veranlagung: `${y - 4} bis ${y - 2}`, zweck: "Förderung des Sports" };
    state.konten[0].anfang = "312,40"; state.konten[1] && (state.konten[1].anfang = "4.870,15");
    const b = (m, d, typ, kat2, text, betrag, konto2 = "bank", extra = {}) => ({ id: uid(), typ, datum: `${y}-${m}-${d}`, beleg: "", text, kat: kat2, konto: konto2, ziel: "", betrag, ...extra });
    const list = [
      b("01", "15", "ein", "beitrag", "Mitgliedsbeiträge Januar (Lastschrift)", "1.240,00"),
      b("01", "20", "aus", "versicherung", "Sportversicherung ARAG", "386,00"),
      b("02", "03", "aus", "verband", "Beitrag Landessportbund", "412,50"),
      b("02", "12", "ein", "spende", "Spende Bäckerei Korn", "250,00", "bank", { spenderName: "Bäckerei Korn GmbH", spenderAdresse: "Hauptstr. 4, 12345 Musterdorf" }),
      b("03", "01", "aus", "uebungsleiter", "Übungsleiter Q1 Jugend", "600,00"),
      b("03", "18", "aus", "material", "Bälle & Leibchen", "189,90", "bar"),
      b("04", "02", "ein", "zuschuss", "Zuschuss Gemeinde Jugendarbeit", "800,00"),
      b("05", "20", "ein", "verkauf", "Sommerfest Getränkeverkauf", "1.385,50", "bar"),
      b("05", "20", "aus", "einkauf", "Getränke Sommerfest", "512,30", "bar"),
      b("06", "15", "ein", "spende", "Spende Familie Müller", "150,00", "bank", { spenderName: "Anna Müller", spenderAdresse: "Gartenweg 2, 12345 Musterdorf" }),
      b("07", "10", "ein", "kurse", "Ferienkurs Teilnahmegebühren", "420,00"),
      b("09", "30", "ein", "zinsen", "Zinsen Tagesgeld", "18,40"),
      b("11", "10", "ein", "spende", "Spende Familie Müller", "100,00", "bank", { spenderName: "Anna Müller", spenderAdresse: "Gartenweg 2, 12345 Musterdorf" }),
      b("12", "31", "aus", "bank", "Kontoführung", "71,40")
    ];
    list.forEach((x, i) => (x.beleg = String(i + 1)));
    list.push({ id: uid(), typ: "um", datum: `${y}-05-22`, beleg: "15", text: "Bareinzahlung Sommerfest", kat: "", konto: "bar", ziel: "bank", betrag: "800,00" });
    state.buchungen = list;
    save(); render(); S.toast("Beispielverein geladen");
  }

  render();
})();
