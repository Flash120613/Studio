/* Nebenkostenabrechnung für private Vermieter */
(function () {
  "use strict";
  const S = window.Studio;
  const { $, $$, esc, eur, num, fmtNum, round2, dateDE, uid } = S;
  const APP = "nebenkosten";
  const FREE_MAX_ABR = 1;
  const FREE_MAX_TENANTS = 2;
  const db = S.store(APP);

  S.init({
    appId: APP, root: "..", title: "Nebenkosten",
    features: [
      "Unbegrenzt viele Abrechnungen & Objekte",
      "Unbegrenzt viele Mietparteien",
      "PDF ohne Wasserzeichen",
      "Aufstellung nach § 35a EStG für deine Mieter",
      "Vorschlag für neue monatliche Vorauszahlung"
    ],
    onProChange: () => render()
  });

  /* ---------- Stammdaten ---------- */
  const KOSTENARTEN = [
    { art: "Grundsteuer", key: "flaeche" },
    { art: "Wasserversorgung (Frischwasser)", key: "verbrauch", unit: "m³" },
    { art: "Entwässerung (Abwasser)", key: "verbrauch", unit: "m³" },
    { art: "Niederschlagswasser", key: "flaeche" },
    { art: "Heizkosten", key: "heizkostenv", unit: "kWh" },
    { art: "Warmwasser", key: "heizkostenv", unit: "m³" },
    { art: "Aufzug", key: "flaeche" },
    { art: "Straßenreinigung", key: "flaeche", p35a: false },
    { art: "Müllbeseitigung", key: "personen" },
    { art: "Gebäudereinigung", key: "flaeche", p35a: true },
    { art: "Ungezieferbekämpfung", key: "flaeche", p35a: true },
    { art: "Gartenpflege", key: "flaeche", p35a: true },
    { art: "Winterdienst", key: "flaeche", p35a: true },
    { art: "Allgemeinstrom (Beleuchtung)", key: "flaeche" },
    { art: "Schornsteinreinigung", key: "einheiten", p35a: true },
    { art: "Sach- und Haftpflichtversicherung", key: "flaeche" },
    { art: "Hauswart / Hausmeister", key: "flaeche", p35a: true },
    { art: "Wartung Rauchwarnmelder", key: "einheiten", p35a: true },
    { art: "Wäschepflege (Gemeinschaftswaschmaschine)", key: "einheiten" },
    { art: "Breitbandnetz / Glasfaser (Bereitstellungsentgelt)", key: "einheiten" },
    { art: "Sonstige Betriebskosten", key: "flaeche" }
  ];
  const KEYS = {
    flaeche: "Wohnfläche",
    personen: "Personen",
    einheiten: "Wohneinheiten",
    verbrauch: "Verbrauch",
    heizkostenv: "Heizkosten-V (Verbrauch + Fläche)",
    direkt: "Direkt zuordnen"
  };
  const NOT_ALLOWED = /verwaltung|reparatur|instandhalt|instandsetz|bankgeb|kontof[üu]hr|r[üu]cklage|porto|leerstand|rechtsanwalt|finanzierung|zinsen|tilgung|kabel.?tv|kabelanschluss/i;

  /* ---------- Zustand ---------- */
  let state = db.load({ list: [], currentId: null, tab: "objekt" });
  const save = () => db.save(state);
  const cur = () => state.list.find((a) => a.id === state.currentId) || null;

  function newAbrechnung(year) {
    const y = year || new Date().getFullYear() - 1;
    return {
      id: uid(),
      objekt: { name: "", adresse: "" },
      vermieter: { name: "", adresse: "", iban: "", tel: "" },
      zeitraum: { von: `${y}-01-01`, bis: `${y}-12-31` },
      einheiten: [{ id: uid(), bez: "Wohnung 1", flaeche: "", mieter: [{ id: uid(), name: "", von: `${y}-01-01`, bis: `${y}-12-31`, personen: "1", vz: "" }] }],
      kosten: [],
      erstellt: new Date().toISOString()
    };
  }

  function exampleAbrechnung() {
    const a = newAbrechnung(2025);
    a.objekt = { name: "Mehrfamilienhaus Lindenstraße", adresse: "Lindenstraße 12, 34117 Kassel" };
    a.vermieter = { name: "Maria Beispiel", adresse: "Am Park 3, 34119 Kassel", iban: "DE00 1234 5678 9012 3456 78", tel: "0561 123456" };
    const u1 = { id: uid(), bez: "EG links", flaeche: "68", mieter: [{ id: uid(), name: "Familie Schneider", von: "2025-01-01", bis: "2025-12-31", personen: "3", vz: "3720" }] };
    const u2 = { id: uid(), bez: "1. OG", flaeche: "54", mieter: [
      { id: uid(), name: "Jonas Wagner", von: "2025-01-01", bis: "2025-06-30", personen: "1", vz: "1380" },
      { id: uid(), name: "Lea Hoffmann", von: "2025-08-01", bis: "2025-12-31", personen: "2", vz: "1000" }
    ] };
    a.einheiten = [u1, u2];
    const t = (u, i) => u.mieter[i].id;
    a.kosten = [
      { id: uid(), art: "Grundsteuer", betrag: "486,00", key: "flaeche" },
      { id: uid(), art: "Wasserversorgung (Frischwasser)", betrag: "742,30", key: "verbrauch", unit: "m³", werte: { [t(u1, 0)]: "98", [t(u2, 0)]: "22", [t(u2, 1)]: "31" }, leer: "2" },
      { id: uid(), art: "Entwässerung (Abwasser)", betrag: "655,10", key: "verbrauch", unit: "m³", werte: { [t(u1, 0)]: "98", [t(u2, 0)]: "22", [t(u2, 1)]: "31" }, leer: "2" },
      { id: uid(), art: "Heizkosten", betrag: "2840,00", key: "heizkostenv", unit: "Einheiten", pct: "70", werte: { [t(u1, 0)]: "612", [t(u2, 0)]: "201", [t(u2, 1)]: "240" }, leer: "15" },
      { id: uid(), art: "Müllbeseitigung", betrag: "398,40", key: "personen" },
      { id: uid(), art: "Gebäudereinigung", betrag: "720,00", key: "flaeche", p35a: true },
      { id: uid(), art: "Allgemeinstrom (Beleuchtung)", betrag: "96,50", key: "flaeche" },
      { id: uid(), art: "Schornsteinreinigung", betrag: "112,00", key: "einheiten", p35a: true },
      { id: uid(), art: "Sach- und Haftpflichtversicherung", betrag: "534,00", key: "flaeche" }
    ];
    return a;
  }

  /* ---------- Rechenkern ---------- */
  function tenancies(a) {
    const out = [];
    for (const u of a.einheiten) for (const m of u.mieter) {
      const von = m.von > a.zeitraum.von ? m.von : a.zeitraum.von;
      const bis = m.bis && m.bis < a.zeitraum.bis ? m.bis : a.zeitraum.bis;
      const days = von && bis && bis >= von ? S.daysBetween(von, bis) : 0;
      out.push({ ...m, unit: u, von, bis, days, pers: num(m.personen), flaeche: num(u.flaeche) });
    }
    return out;
  }

  function compute(a) {
    const D = a.zeitraum.von && a.zeitraum.bis && a.zeitraum.bis >= a.zeitraum.von ? S.daysBetween(a.zeitraum.von, a.zeitraum.bis) : 0;
    const ts = tenancies(a);
    const totalF = a.einheiten.reduce((s, u) => s + num(u.flaeche), 0);
    const N = a.einheiten.length;
    const totalPD = ts.reduce((s, t) => s + t.pers * t.days, 0);
    const res = { D, ts, totalF, rows: {}, landlord: 0, total: 0, errors: [] };
    ts.forEach((t) => (res.rows[t.id] = { items: [], sum: 0, vz: num(t.vz), p35a: 0 }));
    if (!D) { res.errors.push("Bitte einen gültigen Abrechnungszeitraum angeben."); return res; }

    for (const k of a.kosten) {
      const T = num(k.betrag);
      res.total += T;
      let assigned = 0;
      const add = (t, amt, desc) => {
        amt = round2(amt);
        assigned += amt;
        res.rows[t.id].items.push({ k, amt, desc });
        res.rows[t.id].sum += amt;
        if (k.p35a) res.rows[t.id].p35a += amt;
      };
      const tf = (t) => (t.days / D);
      switch (k.key) {
        case "flaeche":
          if (!totalF) { res.errors.push(`„${k.art || "Kostenart"}“: Wohnflächen fehlen.`); break; }
          ts.forEach((t) => add(t, T * (t.flaeche / totalF) * tf(t), `${fmtNum(t.flaeche)} von ${fmtNum(totalF)} m² · ${t.days}/${D} Tage`));
          break;
        case "einheiten":
          ts.forEach((t) => add(t, (T / N) * tf(t), `1 von ${N} Einheiten · ${t.days}/${D} Tage`));
          break;
        case "personen":
          if (!totalPD) { res.errors.push(`„${k.art || "Kostenart"}“: Personenzahlen fehlen.`); break; }
          ts.forEach((t) => add(t, T * (t.pers * t.days) / totalPD, `${fmtNum(t.pers)} Pers. × ${t.days} Tage von ${fmtNum(totalPD, 0)} Personentagen`));
          break;
        case "verbrauch": {
          const w = k.werte || {};
          const tot = ts.reduce((s, t) => s + num(w[t.id]), 0) + num(k.leer);
          if (!tot) { res.errors.push(`„${k.art || "Kostenart"}“: Verbrauchswerte fehlen.`); break; }
          ts.forEach((t) => add(t, T * num(w[t.id]) / tot, `${fmtNum(num(w[t.id]))} von ${fmtNum(tot)} ${esc(k.unit || "")}`));
          break;
        }
        case "heizkostenv": {
          const pct = Math.min(70, Math.max(50, num(k.pct) || 70));
          const w = k.werte || {};
          const tot = ts.reduce((s, t) => s + num(w[t.id]), 0) + num(k.leer);
          if (!tot || !totalF) { res.errors.push(`„${k.art || "Kostenart"}“: Verbrauchswerte oder Flächen fehlen.`); break; }
          const tv = T * pct / 100, tg = T - tv;
          ts.forEach((t) => {
            const v = tv * num(w[t.id]) / tot;
            const g = tg * (t.flaeche / totalF) * tf(t);
            add(t, v + g, `${pct} % Verbrauch: ${fmtNum(num(w[t.id]))}/${fmtNum(tot)} ${esc(k.unit || "")} = ${eur(v)}<br>${100 - pct} % Fläche: ${fmtNum(t.flaeche)}/${fmtNum(totalF)} m² · ${t.days}/${D} T. = ${eur(g)}`);
          });
          break;
        }
        case "direkt": {
          const w = k.werte || {};
          ts.forEach((t) => add(t, num(w[t.id]), "direkt zugeordnet"));
          break;
        }
      }
      res.landlord += T - assigned;
    }
    ts.forEach((t) => { const r = res.rows[t.id]; r.sum = round2(r.sum); r.saldo = round2(r.sum - r.vz); });
    res.landlord = round2(res.landlord);
    return res;
  }

  /* ---------- Rendering ---------- */
  function render() {
    renderList();
    const a = cur();
    const ed = $("#editor");
    if (!a) {
      ed.innerHTML = `<div class="card empty"><div class="big">🏠</div><h3>Noch keine Abrechnung</h3><p>Lege eine neue Abrechnung an oder lade ein Beispiel zum Ausprobieren.</p>
        <div class="row" style="justify-content:center"><button class="btn btn-primary" data-act="new">Neue Abrechnung</button><button class="btn" data-act="example">Beispiel ansehen</button></div></div>`;
      $("[data-act=new]", ed).onclick = createNew;
      $("[data-act=example]", ed).onclick = loadExample;
      return;
    }
    ed.innerHTML = `
      <div class="card">
        <div class="tabs">
          <button data-tab="objekt">1. Objekt & Zeitraum</button>
          <button data-tab="mieter">2. Wohnungen & Mieter</button>
          <button data-tab="kosten">3. Kosten</button>
          <button data-tab="ergebnis">4. Ergebnis & PDF</button>
        </div>
        <section class="tab-panel" data-panel="objekt">${panelObjekt(a)}</section>
        <section class="tab-panel" data-panel="mieter">${panelMieter(a)}</section>
        <section class="tab-panel" data-panel="kosten">${panelKosten(a)}</section>
        <section class="tab-panel" data-panel="ergebnis"><div id="ergebnis"></div></section>
      </div>`;
    const show = S.tabs(ed, (name) => { state.tab = name; save(); if (name === "ergebnis") renderErgebnis(); });
    show(state.tab || "objekt");
    bindInputs(ed, a);
    bindActions(ed, a);
  }

  function renderList() {
    const ul = $("#list");
    if (!state.list.length) { ul.innerHTML = `<li class="muted" style="font-size:.9rem;padding:6px 10px">Noch leer</li>`; return; }
    ul.innerHTML = state.list.map((a) => `<li><button data-id="${a.id}" class="${a.id === state.currentId ? "active" : ""}">
      <span>${esc(a.objekt.name || "Ohne Namen")}</span><small>${esc((a.zeitraum.bis || "").slice(0, 4))}</small></button></li>`).join("");
    $$("button[data-id]", ul).forEach((b) => (b.onclick = () => { state.currentId = b.dataset.id; save(); render(); }));
  }

  function inp(path, value, attrs = "") {
    return `<input data-bind="${path}" value="${esc(value ?? "")}" ${attrs} />`;
  }

  function panelObjekt(a) {
    const deadline = a.zeitraum.bis ? (() => { const d = new Date(a.zeitraum.bis + "T00:00:00"); d.setFullYear(d.getFullYear() + 1); return d.toISOString().slice(0, 10); })() : "";
    const late = deadline && deadline < S.todayISO();
    return `
      <div class="grid grid-2">
        <div class="field"><label>Name des Objekts</label>${inp("objekt.name", a.objekt.name, 'placeholder="z. B. Haus Lindenstraße"')}</div>
        <div class="field"><label>Adresse des Objekts</label>${inp("objekt.adresse", a.objekt.adresse, 'placeholder="Straße Nr., PLZ Ort"')}</div>
        <div class="field"><label>Abrechnungszeitraum von</label>${inp("zeitraum.von", a.zeitraum.von, 'type="date" data-rerender')}</div>
        <div class="field"><label>bis</label>${inp("zeitraum.bis", a.zeitraum.bis, 'type="date" data-rerender')}</div>
      </div>
      ${deadline ? `<div class="alert ${late ? "alert-bad" : "alert-info"} mt-2"><strong>${late ? "Achtung: Frist abgelaufen" : "Abrechnungsfrist"}</strong>Die Abrechnung muss den Mietern spätestens am <b>${dateDE(deadline)}</b> zugehen (§ 556 Abs. 3 BGB).${late ? " Nachforderungen sind danach in der Regel ausgeschlossen. Ein Guthaben musst du trotzdem auszahlen." : ""}</div>` : ""}
      <h3 class="mt-3">Vermieter (erscheint im Briefkopf)</h3>
      <div class="grid grid-2">
        <div class="field"><label>Name</label>${inp("vermieter.name", a.vermieter.name)}</div>
        <div class="field"><label>Anschrift</label>${inp("vermieter.adresse", a.vermieter.adresse)}</div>
        <div class="field"><label>IBAN für Nachzahlungen</label>${inp("vermieter.iban", a.vermieter.iban)}</div>
        <div class="field"><label>Telefon / E-Mail</label>${inp("vermieter.tel", a.vermieter.tel)}</div>
      </div>
      <div class="row mt-3" style="justify-content:space-between">
        <button class="btn btn-danger btn-sm" data-act="delete-abr">Abrechnung löschen</button>
        <div class="row"><button class="btn btn-sm" data-act="copy-year">Für Folgejahr kopieren</button><button class="btn btn-primary" data-goto="mieter">Weiter →</button></div>
      </div>`;
  }

  function panelMieter(a) {
    const nT = a.einheiten.reduce((s, u) => s + u.mieter.length, 0);
    return `
      <p class="muted">Lege jede Wohnung an. Bei einem Mieterwechsel fügst du der Wohnung einfach eine weitere Mietpartei mit Ein- und Auszugsdatum hinzu. Zeiten ohne Mieter gelten als Leerstand und bleiben bei dir.</p>
      ${a.einheiten.map((u, ui) => `
        <div class="card" style="box-shadow:none;background:var(--surface-2)">
          <div class="row-between mb-2">
            <div class="row" style="flex:1">
              <div class="field" style="flex:2;min-width:160px"><label>Bezeichnung</label>${inp(`einheiten.${ui}.bez`, u.bez)}</div>
              <div class="field" style="flex:1;min-width:110px"><label>Wohnfläche (m²)</label>${inp(`einheiten.${ui}.flaeche`, u.flaeche, 'class="num" inputmode="decimal"')}</div>
            </div>
            <button class="icon-btn" title="Wohnung entfernen" data-act="del-unit" data-ui="${ui}">🗑</button>
          </div>
          <div class="table-wrap" style="background:var(--surface)">
            <table class="table">
              <thead><tr><th>Mieter</th><th>Einzug / ab</th><th>Auszug / bis</th><th class="num">Personen</th><th class="num">Vorauszahlungen gesamt (€)</th><th></th></tr></thead>
              <tbody>
                ${u.mieter.map((m, mi) => `<tr>
                  <td>${inp(`einheiten.${ui}.mieter.${mi}.name`, m.name, 'placeholder="Name"')}</td>
                  <td>${inp(`einheiten.${ui}.mieter.${mi}.von`, m.von, 'type="date"')}</td>
                  <td>${inp(`einheiten.${ui}.mieter.${mi}.bis`, m.bis, 'type="date"')}</td>
                  <td style="width:90px">${inp(`einheiten.${ui}.mieter.${mi}.personen`, m.personen, 'class="num" inputmode="decimal"')}</td>
                  <td style="width:160px">${inp(`einheiten.${ui}.mieter.${mi}.vz`, m.vz, 'class="num" inputmode="decimal" placeholder="z. B. 12 × 150"')}</td>
                  <td><button class="icon-btn" title="Mietpartei entfernen" data-act="del-tenant" data-ui="${ui}" data-mi="${mi}">✕</button></td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>
          <button class="btn btn-sm mt-1" data-act="add-tenant" data-ui="${ui}">+ Mietpartei (Mieterwechsel)</button>
        </div>`).join("")}
      <div class="row mt-2" style="justify-content:space-between">
        <button class="btn" data-act="add-unit">+ Wohnung hinzufügen</button>
        <button class="btn btn-primary" data-goto="kosten">Weiter →</button>
      </div>
      <p class="muted mt-1" style="font-size:.85rem">Vorauszahlungen: Summe aller im Zeitraum gezahlten Nebenkosten-Vorauszahlungen. Du kannst auch „12 × 150“ eingeben.${!S.isPro() ? ` · Kostenlos: ${nT}/${FREE_MAX_TENANTS} Mietparteien` : ""}</p>`;
  }

  function panelKosten(a) {
    const ts = tenancies(a);
    const needsValues = (k) => ["verbrauch", "heizkostenv", "direkt"].includes(k.key);
    return `
      <datalist id="kostenarten">${KOSTENARTEN.map((k) => `<option value="${esc(k.art)}">`).join("")}</datalist>
      <p class="muted">Trage die Gesamtbeträge laut Rechnungen bzw. Bescheiden ein. Bei „Verbrauch“ und „Heizkosten-V“ kommen die Zählerstände bzw. Verbrauchswerte je Mietpartei dazu.</p>
      ${a.kosten.length ? "" : `<div class="alert alert-info mb-2">Noch keine Kosten. Füge alle typischen Kostenarten mit einem Klick hinzu und lösche, was du nicht brauchst.</div>`}
      ${a.kosten.map((k, ki) => {
        const warn = NOT_ALLOWED.test(k.art || "");
        return `<div class="card" style="box-shadow:none;background:var(--surface-2)">
          <div class="grid" style="grid-template-columns: minmax(0,2fr) minmax(0,1fr) minmax(0,1.4fr) auto; align-items:end">
            <div class="field"><label>Kostenart</label>${inp(`kosten.${ki}.art`, k.art, 'list="kostenarten" data-rerender-blur')}</div>
            <div class="field"><label>Betrag (€)</label>${inp(`kosten.${ki}.betrag`, k.betrag, 'class="num" inputmode="decimal"')}</div>
            <div class="field"><label>Umlageschlüssel</label><select data-bind="kosten.${ki}.key" data-rerender>${Object.entries(KEYS).map(([v, l]) => `<option value="${v}" ${k.key === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
            <button class="icon-btn" title="Kostenart entfernen" data-act="del-cost" data-ki="${ki}">🗑</button>
          </div>
          ${warn ? `<div class="alert alert-bad mt-1"><strong>Vermutlich nicht umlagefähig</strong>Verwaltungs-, Reparatur-, Instandhaltungs- und Bankkosten sowie Kabel-TV (seit 1.7.2024) dürfen nicht auf Mieter umgelegt werden.</div>` : ""}
          <div class="row mt-1" style="font-size:.9rem">
            <label class="check"><input type="checkbox" data-bind="kosten.${ki}.p35a" ${k.p35a ? "checked" : ""} /> Haushaltsnahe Dienstleistung (§ 35a EStG)</label>
            ${k.key === "heizkostenv" ? `<span class="row" style="gap:6px">Verbrauchsanteil ${inp(`kosten.${ki}.pct`, k.pct || "70", 'class="num" style="width:70px" inputmode="decimal"')} % <small class="muted">(50–70 %)</small></span>` : ""}
            ${["verbrauch", "heizkostenv"].includes(k.key) ? `<span class="row" style="gap:6px">Einheit ${inp(`kosten.${ki}.unit`, k.unit || "", 'style="width:110px" placeholder="m³, kWh …"')}</span>` : ""}
          </div>
          ${needsValues(k) ? `<div class="table-wrap mt-1" style="background:var(--surface)"><table class="table"><thead><tr><th>Mietpartei</th><th>Wohnung</th><th class="num">${k.key === "direkt" ? "Betrag (€)" : "Verbrauch"}</th></tr></thead><tbody>
            ${ts.map((t) => `<tr><td>${esc(t.name || "—")}</td><td>${esc(t.unit.bez)}</td><td style="width:160px">${inp(`kosten.${ki}.werte.${t.id}`, (k.werte || {})[t.id], 'class="num" inputmode="decimal"')}</td></tr>`).join("")}
            ${k.key !== "direkt" ? `<tr><td colspan="2"><span class="muted">Leerstand / Allgemein (bleibt beim Vermieter)</span></td><td>${inp(`kosten.${ki}.leer`, k.leer, 'class="num" inputmode="decimal"')}</td></tr>` : ""}
          </tbody></table></div>` : ""}
        </div>`;
      }).join("")}
      <div class="row mt-2" style="justify-content:space-between">
        <div class="row">
          <button class="btn" data-act="add-cost">+ Kostenart</button>
          ${a.kosten.length ? "" : `<button class="btn" data-act="add-all">Typische Kostenarten einfügen</button>`}
        </div>
        <button class="btn btn-primary" data-goto="ergebnis">Zum Ergebnis →</button>
      </div>`;
  }

  function renderErgebnis() {
    const a = cur(); if (!a) return;
    const r = compute(a);
    const el = $("#ergebnis");
    const pro = S.isPro();
    const sumNach = r.ts.reduce((s, t) => s + Math.max(0, r.rows[t.id].saldo), 0);
    const sumGut = r.ts.reduce((s, t) => s + Math.max(0, -r.rows[t.id].saldo), 0);
    el.innerHTML = `
      ${r.errors.length ? `<div class="alert alert-warn mb-2"><strong>Bitte prüfen</strong>${r.errors.map(esc).join("<br>")}</div>` : ""}
      <div class="grid grid-4 mb-2">
        <div class="stat"><div class="stat-label">Gesamtkosten</div><div class="stat-value">${eur(r.total)}</div></div>
        <div class="stat neg"><div class="stat-label">Nachzahlungen</div><div class="stat-value">${eur(sumNach)}</div></div>
        <div class="stat pos"><div class="stat-label">Guthaben</div><div class="stat-value">${eur(sumGut)}</div></div>
        <div class="stat"><div class="stat-label">Dein Anteil (Leerstand)</div><div class="stat-value">${eur(r.landlord)}</div></div>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Mietpartei</th><th>Wohnung</th><th>Zeitraum</th><th class="num">Kosten</th><th class="num">Vorauszahlung</th><th class="num">Ergebnis</th><th></th></tr></thead>
          <tbody>${r.ts.map((t) => { const row = r.rows[t.id]; return `<tr>
            <td><strong>${esc(t.name || "—")}</strong></td><td>${esc(t.unit.bez)}</td><td class="nowrap">${dateDE(t.von)} – ${dateDE(t.bis)}</td>
            <td class="num">${eur(row.sum)}</td><td class="num">${eur(row.vz)}</td>
            <td class="num"><strong style="color:${row.saldo > 0 ? "var(--bad)" : "var(--ok)"}">${eur(Math.abs(row.saldo))}</strong><br><small class="muted">${row.saldo > 0 ? "Nachzahlung" : "Guthaben"}</small></td>
            <td><button class="btn btn-sm" data-print="${t.id}">PDF</button></td></tr>`; }).join("")}</tbody>
        </table>
      </div>
      <div class="row mt-2">
        <button class="btn btn-primary" data-print-all>Alle Abrechnungen drucken / als PDF</button>
        <span class="muted" style="font-size:.88rem">Im Druckdialog „Als PDF speichern“ wählen.${pro ? "" : " Kostenlos mit kleinem Wasserzeichen."}</span>
      </div>
      <div class="card mt-2" style="box-shadow:none;background:var(--surface-2)">
        <div class="row-between"><h3 class="mb-0">Neue Vorauszahlung vorschlagen ${pro ? "" : '<span class="badge badge-pro">PRO</span>'}</h3>
        ${pro ? "" : `<button class="btn btn-sm" data-open-paywall-local>Freischalten</button>`}</div>
        ${pro ? `<p class="muted mt-1" style="font-size:.9rem">Basierend auf den tatsächlichen Kosten (auf 12 Monate hochgerechnet, aufgerundet auf 5 €) + 5 % Puffer für Preissteigerungen. Der Vorschlag erscheint im PDF.</p>
          <div class="table-wrap"><table class="table"><thead><tr><th>Mietpartei</th><th class="num">bisher / Monat</th><th class="num">Vorschlag / Monat</th></tr></thead><tbody>
          ${r.ts.map((t) => { const row = r.rows[t.id]; const months = t.days / 30.4167; const old = months ? row.vz / months : 0; return `<tr><td>${esc(t.name)}</td><td class="num">${eur(old)}</td><td class="num"><strong>${eur(suggestVZ(row.sum, t.days))}</strong></td></tr>`; }).join("")}
          </tbody></table></div>` : `<p class="muted mt-1 mb-0" style="font-size:.9rem">Berechnet für jede Mietpartei eine passende neue monatliche Vorauszahlung und schreibt sie in die Abrechnung. So vermeidest du hohe Nachzahlungen im nächsten Jahr.</p>`}
      </div>`;
    $$("[data-print]", el).forEach((b) => (b.onclick = () => printTenants(a, r, [b.dataset.print])));
    $("[data-print-all]", el).onclick = () => printTenants(a, r, r.ts.map((t) => t.id));
    const pw = $("[data-open-paywall-local]", el); if (pw) pw.onclick = () => S.openPaywall("Vorauszahlungs-Vorschlag ist Teil von Pro.");
  }

  function suggestVZ(sum, days) {
    if (!days) return 0;
    const yearly = sum / days * 365 * 1.05;
    return Math.ceil(yearly / 12 / 5) * 5;
  }

  /* ---------- PDF ---------- */
  function printTenants(a, r, ids) {
    const pro = S.isPro();
    if (!pro && !a.example && tenantCount(a) > FREE_MAX_TENANTS) return S.openPaywall(`Die kostenlose Version druckt Abrechnungen mit bis zu ${FREE_MAX_TENANTS} Mietparteien.`);
    const pages = ids.map((id, idx) => {
      const t = r.ts.find((x) => x.id === id); const row = r.rows[id];
      const nach = row.saldo > 0;
      return `<div style="${idx ? "break-before:page;" : ""}">
        <div style="font-size:8.5pt;color:#555">${esc(a.vermieter.name)} · ${esc(a.vermieter.adresse)}</div>
        <div style="margin:14px 0 22px">${esc(t.name)}<br>${esc(a.objekt.adresse)}${t.unit.bez ? `<br>${esc(t.unit.bez)}` : ""}</div>
        <div style="text-align:right;font-size:9.5pt">${dateDE(S.todayISO())}</div>
        <h1>Betriebskostenabrechnung ${esc(a.zeitraum.bis.slice(0, 4))}</h1>
        <div class="meta">
          <div><b>Objekt:</b> ${esc(a.objekt.name)}${a.objekt.adresse ? ", " + esc(a.objekt.adresse) : ""}</div>
          <div><b>Wohnung:</b> ${esc(t.unit.bez)} (${fmtNum(t.flaeche)} m²)</div>
          <div><b>Abrechnungszeitraum:</b> ${dateDE(a.zeitraum.von)} – ${dateDE(a.zeitraum.bis)} (${r.D} Tage)</div>
          <div><b>Ihr Nutzungszeitraum:</b> ${dateDE(t.von)} – ${dateDE(t.bis)} (${t.days} Tage)</div>
          <div><b>Gesamtwohnfläche:</b> ${fmtNum(r.totalF)} m² · ${a.einheiten.length} Einheiten</div>
          <div><b>Personen:</b> ${fmtNum(t.pers)}</div>
        </div>
        <p>Sehr geehrte/r ${esc(t.name)},<br>für den oben genannten Zeitraum rechne ich die Betriebskosten wie folgt ab:</p>
        <table class="table">
          <thead><tr><th>Kostenart</th><th class="num">Gesamtkosten</th><th>Schlüssel</th><th>Berechnung Ihres Anteils</th><th class="num">Ihr Anteil</th></tr></thead>
          <tbody>${row.items.map((it) => `<tr><td>${esc(it.k.art)}</td><td class="num">${eur(num(it.k.betrag))}</td><td>${KEYS[it.k.key].replace(" (Verbrauch + Fläche)", "")}</td><td style="font-size:8.5pt">${it.desc}</td><td class="num">${eur(it.amt)}</td></tr>`).join("")}</tbody>
          <tfoot>
            <tr><td colspan="4">Summe Ihrer Betriebskosten</td><td class="num">${eur(row.sum)}</td></tr>
            <tr><td colspan="4">abzüglich geleisteter Vorauszahlungen</td><td class="num">− ${eur(row.vz)}</td></tr>
            <tr><td colspan="4">${nach ? "Nachzahlung" : "Guthaben"}</td><td class="num">${eur(Math.abs(row.saldo))}</td></tr>
          </tfoot>
        </table>
        <p class="mt-2">${nach
          ? `Bitte überweisen Sie den Nachzahlungsbetrag von <b>${eur(row.saldo)}</b> innerhalb von 30 Tagen nach Zugang dieser Abrechnung${a.vermieter.iban ? ` auf das Konto <b>${esc(a.vermieter.iban)}</b>` : ""}.`
          : `Das Guthaben von <b>${eur(-row.saldo)}</b> erstatte ich Ihnen in den nächsten Tagen auf Ihr bekanntes Konto.`}</p>
        ${pro ? `<p>Ab dem nächsten Monat beträgt die monatliche Betriebskostenvorauszahlung <b>${eur(suggestVZ(row.sum, t.days))}</b> (§ 560 Abs. 4 BGB).</p>` : ""}
        ${pro && row.p35a > 0 ? `<h2>Haushaltsnahe Dienstleistungen (§ 35a EStG)</h2><p style="font-size:9pt">In Ihren Betriebskosten sind folgende Aufwendungen für haushaltsnahe Dienstleistungen enthalten, die Sie ggf. in Ihrer Steuererklärung geltend machen können (anrechenbar sind nur Arbeitskosten, nicht Material):</p>
          <table class="table"><tbody>${row.items.filter((it) => it.k.p35a).map((it) => `<tr><td>${esc(it.k.art)}</td><td class="num">${eur(it.amt)}</td></tr>`).join("")}</tbody><tfoot><tr><td>Summe</td><td class="num">${eur(row.p35a)}</td></tr></tfoot></table>` : ""}
        <p style="font-size:9pt;margin-top:14px">Die Belege zu dieser Abrechnung können Sie nach Terminabsprache bei mir einsehen${a.vermieter.tel ? ` (${esc(a.vermieter.tel)})` : ""}. Einwendungen gegen die Abrechnung sind spätestens bis zum Ablauf des zwölften Monats nach Zugang mitzuteilen (§ 556 Abs. 3 BGB).</p>
        <p class="mt-2">Mit freundlichen Grüßen<br><br>${esc(a.vermieter.name)}</p>
      </div>`;
    }).join("");
    S.printDoc(pages, { watermark: !pro, title: `Betriebskostenabrechnung ${a.zeitraum.bis.slice(0, 4)}` });
  }

  /* ---------- Eingaben ---------- */
  function setPath(obj, path, val) {
    const parts = path.split(".");
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (o[p] === undefined || o[p] === null) o[p] = {};
      o = o[p];
    }
    o[parts[parts.length - 1]] = val;
  }

  function evalShorthand(v) { // "12 × 150" / "12*150" → "1800"
    const m = String(v).match(/^\s*(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*$/i);
    return m ? String(round2(num(m[1]) * num(m[2]))).replace(".", ",") : v;
  }

  function bindInputs(root, a) {
    $$("[data-bind]", root).forEach((el) => {
      const path = el.dataset.bind;
      const handler = () => {
        let v = el.type === "checkbox" ? el.checked : el.value;
        setPath(a, path, v);
        save();
        if (path === "objekt.name") renderList();
      };
      el.addEventListener("input", handler);
      el.addEventListener("change", () => {
        if (/\.vz$/.test(path)) { const n = evalShorthand(el.value); if (n !== el.value) { el.value = n; setPath(a, path, n); save(); } }
        if (path.match(/^kosten\.\d+\.key$/)) {
          // Standard-Einheit beim Wechsel auf Verbrauch
        }
        if (el.hasAttribute("data-rerender")) rerenderKeepTab();
      });
      if (el.hasAttribute("data-rerender-blur")) el.addEventListener("change", () => {
        // beim Auswählen einer Standard-Kostenart Schlüssel & §35a vorbelegen
        const m = path.match(/^kosten\.(\d+)\.art$/);
        if (m) {
          const k = a.kosten[+m[1]]; const def = KOSTENARTEN.find((x) => x.art === k.art);
          if (def && !k._touched) { k.key = def.key; k.unit = def.unit || k.unit; k.p35a = !!def.p35a; save(); }
        }
        rerenderKeepTab();
      });
    });
    $$("[data-goto]", root).forEach((b) => (b.onclick = () => { state.tab = b.dataset.goto; save(); render(); window.scrollTo({ top: $("#app").offsetTop - 70, behavior: "smooth" }); }));
  }

  function rerenderKeepTab() { const y = window.scrollY; render(); window.scrollTo(0, y); }

  function tenantCount(a) { return a.einheiten.reduce((s, u) => s + u.mieter.length, 0); }

  function bindActions(root, a) {
    const on = (act, fn) => $$(`[data-act="${act}"]`, root).forEach((b) => (b.onclick = () => fn(b)));
    const y = a.zeitraum.bis.slice(0, 4);
    on("add-unit", () => {
      if (!S.isPro() && tenantCount(a) >= FREE_MAX_TENANTS) return S.openPaywall(`In der kostenlosen Version sind bis zu ${FREE_MAX_TENANTS} Mietparteien möglich.`);
      a.einheiten.push({ id: uid(), bez: `Wohnung ${a.einheiten.length + 1}`, flaeche: "", mieter: [{ id: uid(), name: "", von: a.zeitraum.von, bis: a.zeitraum.bis, personen: "1", vz: "" }] });
      save(); rerenderKeepTab();
    });
    on("add-tenant", (b) => {
      if (!S.isPro() && tenantCount(a) >= FREE_MAX_TENANTS) return S.openPaywall(`In der kostenlosen Version sind bis zu ${FREE_MAX_TENANTS} Mietparteien möglich.`);
      a.einheiten[+b.dataset.ui].mieter.push({ id: uid(), name: "", von: a.zeitraum.von, bis: a.zeitraum.bis, personen: "1", vz: "" });
      save(); rerenderKeepTab();
    });
    on("del-unit", async (b) => {
      if (a.einheiten.length <= 1) return S.toast("Mindestens eine Wohnung wird benötigt.");
      if (!(await S.confirmDialog("Diese Wohnung samt Mietern entfernen?"))) return;
      a.einheiten.splice(+b.dataset.ui, 1); save(); rerenderKeepTab();
    });
    on("del-tenant", (b) => {
      const u = a.einheiten[+b.dataset.ui];
      if (u.mieter.length <= 1) return S.toast("Eine Wohnung braucht mindestens eine Mietpartei. Entferne sonst die Wohnung.");
      u.mieter.splice(+b.dataset.mi, 1); save(); rerenderKeepTab();
    });
    on("add-cost", () => { a.kosten.push({ id: uid(), art: "", betrag: "", key: "flaeche", werte: {} }); save(); rerenderKeepTab(); });
    on("add-all", () => {
      const common = ["Grundsteuer", "Wasserversorgung (Frischwasser)", "Entwässerung (Abwasser)", "Heizkosten", "Müllbeseitigung", "Gebäudereinigung", "Gartenpflege", "Allgemeinstrom (Beleuchtung)", "Schornsteinreinigung", "Sach- und Haftpflichtversicherung"];
      common.forEach((art) => { const d = KOSTENARTEN.find((k) => k.art === art); a.kosten.push({ id: uid(), art, betrag: "", key: d.key, unit: d.unit || "", p35a: !!d.p35a, pct: "70", werte: {} }); });
      save(); rerenderKeepTab();
    });
    on("del-cost", (b) => { a.kosten.splice(+b.dataset.ki, 1); save(); rerenderKeepTab(); });
    on("delete-abr", async () => {
      if (!(await S.confirmDialog("Diese Abrechnung endgültig löschen?"))) return;
      state.list = state.list.filter((x) => x.id !== a.id); state.currentId = state.list[0]?.id || null; state.tab = "objekt"; save(); render();
    });
    on("copy-year", () => {
      if (!canCreate()) return;
      const n = JSON.parse(JSON.stringify(a));
      const ny = +y + 1;
      n.id = uid(); n.zeitraum = { von: `${ny}-01-01`, bis: `${ny}-12-31` }; n.erstellt = new Date().toISOString();
      const idMap = {};
      n.einheiten.forEach((u) => {
        u.id = uid();
        u.mieter = u.mieter.filter((m) => !m.bis || m.bis >= a.zeitraum.bis).map((m) => { const nid = uid(); idMap[m.id] = nid; return { ...m, id: nid, von: n.zeitraum.von, bis: n.zeitraum.bis, vz: "" }; });
        if (!u.mieter.length) u.mieter.push({ id: uid(), name: "", von: n.zeitraum.von, bis: n.zeitraum.bis, personen: "1", vz: "" });
      });
      n.kosten.forEach((k) => { k.id = uid(); k.betrag = ""; k.werte = {}; k.leer = ""; });
      state.list.push(n); state.currentId = n.id; state.tab = "kosten"; save(); render();
      S.toast(`Abrechnung ${ny} angelegt – Mieter & Kostenarten übernommen`);
    });
  }

  function canCreate() {
    if (!S.isPro() && state.list.length >= FREE_MAX_ABR) {
      S.openPaywall("Die kostenlose Version umfasst eine Abrechnung. Mit Pro legst du beliebig viele Objekte und Jahre an.");
      return false;
    }
    return true;
  }

  function createNew() {
    if (!canCreate()) return;
    const a = newAbrechnung();
    state.list.push(a); state.currentId = a.id; state.tab = "objekt"; save(); render();
  }

  function loadExample() {
    const ex = exampleAbrechnung();
    if (!S.isPro() && state.list.length >= FREE_MAX_ABR) {
      // Beispiel ersetzt im Free-Modus nur ein anderes Beispiel
      const exIdx = state.list.findIndex((x) => x.example);
      if (exIdx === -1) return S.openPaywall("Die kostenlose Version umfasst eine Abrechnung. Lösche deine bestehende, um das Beispiel anzusehen, oder hole dir Pro.");
      state.list.splice(exIdx, 1);
    }
    ex.example = true;
    state.list.push(ex); state.currentId = ex.id; state.tab = "ergebnis"; save(); render();
    S.toast("Beispiel geladen – schau dir das Ergebnis an");
  }

  $("#btn-new").onclick = createNew;
  $("#btn-example").onclick = loadExample;
  $("#btn-backup").onclick = () => S.exportBackup(APP, state);
  $("#btn-restore").onclick = () => S.importBackup(APP, (data) => { state = data; save(); render(); });

  if (!state.currentId && state.list.length) state.currentId = state.list[0].id;
  render();
})();
