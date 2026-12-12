/* Nebenkosten-Check für Mieter */
(function () {
  "use strict";
  const S = window.Studio;
  const { $, $$, esc, eur, num, round2, dateDE, uid, fmtNum } = S;
  const APP = "nkcheck";
  const db = S.store(APP);

  // Orientierungswerte in €/m² pro Monat (gerundet, bundesweit) – nur für Plausibilität
  const ARTEN = [
    { art: "Grundsteuer", ref: 0.20 },
    { art: "Wasser / Abwasser", ref: 0.36 },
    { art: "Heizkosten", ref: 1.00, heiz: true },
    { art: "Warmwasser", ref: 0.32, heiz: true },
    { art: "Heiz- und Warmwasserkosten (zusammen)", ref: 1.30, heiz: true },
    { art: "Aufzug", ref: 0.18 },
    { art: "Straßenreinigung", ref: 0.04 },
    { art: "Müllbeseitigung", ref: 0.19 },
    { art: "Gebäudereinigung", ref: 0.20 },
    { art: "Gartenpflege", ref: 0.11 },
    { art: "Allgemeinstrom / Beleuchtung", ref: 0.06 },
    { art: "Schornsteinreinigung", ref: 0.04 },
    { art: "Versicherungen", ref: 0.22 },
    { art: "Hausmeister", ref: 0.25 },
    { art: "Wartung (Rauchmelder, Heizung)", ref: 0.06 },
    { art: "Breitband / Glasfaser-Bereitstellung", ref: 0.06 },
    { art: "Sonstige Betriebskosten", ref: null },
    // nicht umlagefähig
    { art: "Verwaltungskosten", bad: "Verwaltungskosten trägt bei Wohnraum immer der Vermieter (§ 1 Abs. 2 BetrKV)." },
    { art: "Reparaturen / Instandhaltung", bad: "Reparatur- und Instandhaltungskosten sind keine Betriebskosten (§ 1 Abs. 2 BetrKV)." },
    { art: "Instandhaltungsrücklage", bad: "Rücklagen sind Sache des Eigentümers und dürfen nicht umgelegt werden." },
    { art: "Bank- / Kontoführungsgebühren", bad: "Bank- und Kontogebühren gehören zur Verwaltung und sind nicht umlagefähig." },
    { art: "Kabel-TV / Kabelanschluss", bad: "Seit dem 1. Juli 2024 dürfen Kosten für Kabel-TV nicht mehr über die Nebenkosten abgerechnet werden (Wegfall des Nebenkostenprivilegs)." },
    { art: "Leerstand", bad: "Kosten für leerstehende Wohnungen trägt der Vermieter." }
  ];
  const BAD_RX = /verwaltung|reparatur|instandhalt|instandsetz|r[üu]cklage|bank|kontof[üu]hr|kabel.?(tv|fernseh|anschluss)|leerstand|porto|zinsen|finanzierung/i;

  S.init({
    appId: APP, root: "..", title: "Nebenkosten-Check",
    features: ["Vergleich jeder Position mit Durchschnittswerten", "Fertig formuliertes Widerspruchsschreiben als PDF", "Anforderung der Belegeinsicht", "Jedes Jahr wieder prüfen"],
    onProChange: () => render()
  });

  const lastYear = new Date().getFullYear() - 1;
  const fresh = () => ({
    step: 1,
    von: `${lastYear}-01-01`, bis: `${lastYear}-12-31`, zugang: S.todayISO(),
    flaeche: "", personen: "", vzMonat: "", vzAngerechnet: "", ergebnis: "", ergebnisTyp: "nach",
    pos: [{ id: uid(), art: "Grundsteuer", betrag: "" }, { id: uid(), art: "Wasser / Abwasser", betrag: "" }, { id: uid(), art: "Heizkosten", betrag: "" }, { id: uid(), art: "Müllbeseitigung", betrag: "" }],
    q: { verbrauch: null, fernablesbar: null, info: null, schluessel: null, belege: null },
    me: { name: "", adresse: "" }, vm: { name: "", adresse: "" }, briefExtra: ""
  });
  let st = db.load(fresh());
  const save = () => db.save(st);

  /* ---------- Analyse ---------- */
  function analyze() {
    const f = []; // {lvl: bad|warn|ok, title, text, save, pro, point}
    const months = st.von && st.bis ? Math.max(1, Math.round(S.daysBetween(st.von, st.bis) / 30.4167)) : 12;
    const fl = num(st.flaeche);
    const nach = st.ergebnisTyp === "nach" ? num(st.ergebnis) : 0;
    let heiz = 0;
    st.pos.forEach((p) => { const a = ARTEN.find((x) => x.art === p.art); if (a && a.heiz) heiz += num(p.betrag); });

    // 1. Abrechnungsfrist
    if (st.bis && st.zugang) {
      const dl = new Date(st.bis + "T00:00:00"); dl.setFullYear(dl.getFullYear() + 1);
      const dlIso = dl.toISOString().slice(0, 10);
      if (st.zugang > dlIso) f.push({ lvl: "bad", title: "Abrechnung kam zu spät", text: `Die Abrechnung hätte dir bis ${dateDE(dlIso)} zugehen müssen. Du hast sie am ${dateDE(st.zugang)} erhalten. Eine Nachzahlung kann der Vermieter dann in aller Regel nicht mehr verlangen (§ 556 Abs. 3 Satz 3 BGB). Ein Guthaben muss er trotzdem auszahlen.`, save: nach, point: `Die Abrechnung ist mir erst am ${dateDE(st.zugang)} und damit nach Ablauf der Abrechnungsfrist (${dateDE(dlIso)}) zugegangen. Eine Nachforderung ist gemäß § 556 Abs. 3 Satz 3 BGB ausgeschlossen.` });
      else f.push({ lvl: "ok", title: "Abrechnungsfrist eingehalten", text: `Zugang bis ${dateDE(dlIso)} war rechtzeitig.` });
      const ew = new Date(st.zugang + "T00:00:00"); ew.setFullYear(ew.getFullYear() + 1);
      f.push({ lvl: "info", title: `Deine Widerspruchsfrist: ${dateDE(ew.toISOString().slice(0, 10))}`, text: "Bis dahin musst du Einwendungen gegen die Abrechnung beim Vermieter erheben (§ 556 Abs. 3 Satz 5 BGB)." });
    }
    // 2. Zeitraum
    if (st.von && st.bis && S.daysBetween(st.von, st.bis) > 366) f.push({ lvl: "bad", title: "Abrechnungszeitraum länger als 12 Monate", text: "Der Abrechnungszeitraum darf höchstens ein Jahr betragen (§ 556 Abs. 3 Satz 1 BGB). Die Abrechnung ist insoweit fehlerhaft.", point: "Der Abrechnungszeitraum überschreitet die gesetzlich zulässigen zwölf Monate (§ 556 Abs. 3 Satz 1 BGB)." });

    // 3. Unzulässige Positionen
    st.pos.forEach((p) => {
      const a = ARTEN.find((x) => x.art === p.art);
      const isBad = (a && a.bad) || (!a && BAD_RX.test(p.art || ""));
      if (isBad && num(p.betrag)) f.push({ lvl: "bad", title: `Nicht umlagefähig: ${p.art}`, text: (a && a.bad) || "Diese Position klingt nach Verwaltungs-, Reparatur- oder Finanzierungskosten. Die sind nicht umlagefähig.", save: num(p.betrag), point: `Die Position „${p.art}“ (${eur(num(p.betrag))}) ist nicht umlagefähig. ${(a && a.bad) || "Es handelt sich nicht um Betriebskosten im Sinne von § 2 BetrKV."}` });
    });

    // 4. Heizkosten
    if (heiz) {
      if (st.q.verbrauch === false) f.push({ lvl: "bad", title: "Heizkosten nicht nach Verbrauch abgerechnet", text: `Wurden Heiz-/Warmwasserkosten nicht verbrauchsabhängig abgerechnet, darfst du deinen Anteil um 15 % kürzen (§ 12 Abs. 1 HeizkostenV). Das sind ca. ${eur(heiz * 0.15)}.`, save: round2(heiz * 0.15), point: `Die Heiz- und Warmwasserkosten wurden nicht verbrauchsabhängig abgerechnet. Ich mache von meinem Kürzungsrecht gemäß § 12 Abs. 1 HeizkostenV Gebrauch und kürze meinen Anteil um 15 % (${eur(heiz * 0.15)}).` });
      if (st.q.fernablesbar === true && st.q.info === false) f.push({ lvl: "bad", title: "Keine monatlichen Verbrauchsinformationen", text: `Bei fernablesbaren Zählern muss der Vermieter dir seit 2022 monatlich deinen Verbrauch mitteilen (§ 6a HeizkostenV). Ohne diese Info darfst du die Heizkosten um 3 % kürzen. Das sind ca. ${eur(heiz * 0.03)}.`, save: round2(heiz * 0.03), point: `Trotz fernablesbarer Ausstattung wurden mir keine monatlichen Abrechnungs- bzw. Verbrauchsinformationen nach § 6a HeizkostenV mitgeteilt. Ich kürze meinen Anteil an den Heiz- und Warmwasserkosten daher gemäß § 12 Abs. 1 HeizkostenV um 3 % (${eur(heiz * 0.03)}).` });
    }

    // 5. Vorauszahlungen
    const soll = num(st.vzMonat) * months;
    if (num(st.vzMonat) && st.vzAngerechnet !== "" && soll - num(st.vzAngerechnet) > 1) f.push({ lvl: "bad", title: "Vorauszahlungen zu niedrig angerechnet", text: `Du hast ${months} × ${eur(num(st.vzMonat))} = ${eur(soll)} gezahlt, angerechnet wurden aber nur ${eur(num(st.vzAngerechnet))}. Differenz: ${eur(soll - num(st.vzAngerechnet))}.`, save: round2(soll - num(st.vzAngerechnet)), point: `Es wurden nur ${eur(num(st.vzAngerechnet))} an Vorauszahlungen berücksichtigt. Tatsächlich habe ich ${months} × ${eur(num(st.vzMonat))} = ${eur(soll)} gezahlt. Ich bitte um Korrektur der Differenz von ${eur(soll - num(st.vzAngerechnet))}.` });

    // 6. Schlüssel & Belege
    if (st.q.schluessel === false) f.push({ lvl: "warn", title: "Umlageschlüssel nicht nachvollziehbar", text: "Eine Abrechnung muss Gesamtkosten, Verteilerschlüssel, deinen Anteil und die Vorauszahlungen enthalten. Fehlt das, ist sie formell unwirksam und eine Nachzahlung wird zunächst nicht fällig.", point: "Die Abrechnung ist nicht nachvollziehbar, da die Gesamtkosten und/oder die angewandten Verteilerschlüssel nicht (vollständig) angegeben sind. Damit genügt sie nicht den formellen Anforderungen; eine Nachforderung ist nicht fällig." });

    // 7. Plausibilität (Pro-Detail)
    const plaus = [];
    if (fl) st.pos.forEach((p) => {
      const a = ARTEN.find((x) => x.art === p.art);
      if (!a || !a.ref || !num(p.betrag)) return;
      const perM = num(p.betrag) / fl / months;
      const ratio = perM / a.ref;
      plaus.push({ p, a, perM, ratio });
    });
    const high = plaus.filter((x) => x.ratio > 1.6);
    high.forEach((x) => f.push({ lvl: "warn", pro: true, title: `Auffällig hoch: ${x.p.art}`, text: `${fmtNum(x.perM, 2)} €/m² im Monat, etwa ${fmtNum(x.ratio, 1)}-mal so viel wie der Durchschnitt (ca. ${fmtNum(x.a.ref, 2)} €/m²). Das ist kein Beweis für einen Fehler, aber ein guter Grund, die Belege anzufordern.`, point: `Die Kosten für „${x.p.art}“ erscheinen mit ${fmtNum(x.perM, 2)} €/m² monatlich ungewöhnlich hoch (Gebot der Wirtschaftlichkeit, § 556 Abs. 3 Satz 1 BGB). Ich bitte um Erläuterung und Vorlage der Rechnungen.` }));

    const total = round2(f.reduce((s, x) => s + (x.save || 0), 0));
    return { f, total, plaus, months, nach };
  }

  /* ---------- Render ---------- */
  function render() {
    const ed = $("#editor");
    const steps = ["Eckdaten", "Positionen", "Fragen", "Ergebnis"];
    ed.innerHTML = `
      <div class="row-between">
        <div class="steps">${steps.map((s, i) => `<button data-step="${i + 1}" class="${st.step === i + 1 ? "active" : st.step > i + 1 ? "done" : ""}">${st.step > i + 1 ? "✓ " : ""}${i + 1}. ${s}</button>`).join("")}</div>
        <button class="btn btn-sm btn-ghost" id="reset">Neu beginnen</button>
      </div>
      <div id="stepbody">${[step1, step2, step3, step4][st.step - 1]()}</div>`;
    $$("[data-step]", ed).forEach((b) => (b.onclick = () => go(+b.dataset.step)));
    $("#reset", ed).onclick = async () => { if (await S.confirmDialog("Alle Eingaben löschen und neu beginnen?", "Neu beginnen")) { st = fresh(); save(); render(); } };
    S.bind(ed, st, { onInput: () => save(), onChange: (p, el) => { save(); if (el.hasAttribute("data-rr")) rerender(); } });
    $$("[data-go]", ed).forEach((b) => (b.onclick = () => go(+b.dataset.go)));
    bindStep(ed);
  }
  function go(n) { st.step = n; save(); render(); window.scrollTo({ top: $("#app").offsetTop - 70, behavior: "smooth" }); }
  function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }
  const inp = (path, v, attrs = "") => `<input data-bind="${path}" value="${esc(v ?? "")}" ${attrs} />`;

  function step1() {
    return `
      <h3>Eckdaten aus deiner Abrechnung</h3>
      <div class="grid grid-3">
        <div class="field"><label>Abrechnungszeitraum von</label>${inp("von", st.von, 'type="date"')}</div>
        <div class="field"><label>bis</label>${inp("bis", st.bis, 'type="date"')}</div>
        <div class="field"><label>Abrechnung erhalten am</label>${inp("zugang", st.zugang, 'type="date"')}<span class="hint">Datum, an dem sie im Briefkasten/Postfach war</span></div>
        <div class="field"><label>Deine Wohnfläche (m²)</label>${inp("flaeche", st.flaeche, 'class="num" inputmode="decimal" placeholder="z. B. 62"')}</div>
        <div class="field"><label>Personen im Haushalt</label>${inp("personen", st.personen, 'class="num" inputmode="numeric"')}</div>
        <div class="field"><label>Monatliche Vorauszahlung (€)</label>${inp("vzMonat", st.vzMonat, 'class="num" inputmode="decimal" placeholder="laut Mietvertrag / Kontoauszug"')}</div>
        <div class="field"><label>In der Abrechnung angerechnete Vorauszahlungen (€)</label>${inp("vzAngerechnet", st.vzAngerechnet, 'class="num" inputmode="decimal"')}</div>
        <div class="field"><label>Ergebnis der Abrechnung</label><select data-bind="ergebnisTyp"><option value="nach" ${st.ergebnisTyp === "nach" ? "selected" : ""}>Nachzahlung</option><option value="gut" ${st.ergebnisTyp === "gut" ? "selected" : ""}>Guthaben</option></select></div>
        <div class="field"><label>Betrag (€)</label>${inp("ergebnis", st.ergebnis, 'class="num" inputmode="decimal"')}</div>
      </div>
      <div class="row mt-3" style="justify-content:flex-end"><button class="btn btn-primary" data-go="2">Weiter: Positionen →</button></div>`;
  }

  function step2() {
    const opts = (sel) => `<option value="">Kostenart wählen…</option>` + ARTEN.map((a) => `<option ${a.art === sel ? "selected" : ""}>${esc(a.art)}</option>`).join("") + (sel && !ARTEN.find((a) => a.art === sel) ? `<option selected>${esc(sel)}</option>` : "") + `<option value="__custom">Andere (eigene Bezeichnung)…</option>`;
    const sum = st.pos.reduce((s, p) => s + num(p.betrag), 0);
    return `
      <h3>Die einzelnen Kostenpositionen</h3>
      <p class="muted">Übertrage jede Position aus deiner Abrechnung mit <b>deinem Anteil</b> (nicht den Gesamtkosten des Hauses). Steht etwas drin, das hier nicht auftaucht, wähle „Andere“.</p>
      <div class="table-wrap"><table class="table"><thead><tr><th>Kostenart</th><th class="num">Dein Anteil (€)</th><th></th></tr></thead><tbody>
        ${st.pos.map((p, i) => `<tr><td><select data-pos="${i}">${opts(p.art)}</select></td><td style="width:170px">${inp(`pos.${i}.betrag`, p.betrag, 'class="num" inputmode="decimal"')}</td><td><button class="icon-btn" data-delpos="${i}">✕</button></td></tr>`).join("")}
      </tbody><tfoot><tr><td>Summe deiner Kosten</td><td class="num" id="possum">${eur(sum)}</td><td></td></tr></tfoot></table></div>
      <button class="btn btn-sm mt-1" id="addpos">+ Position</button>
      <div class="row mt-3" style="justify-content:space-between"><button class="btn" data-go="1">← Zurück</button><button class="btn btn-primary" data-go="3">Weiter: Fragen →</button></div>`;
  }

  function yn(key, label, hint) {
    const v = st.q[key];
    return `<div class="q"><div><div style="font-weight:600">${label}</div>${hint ? `<div class="muted" style="font-size:.85rem">${hint}</div>` : ""}</div>
      <span class="yn" data-q="${key}"><button data-v="1" class="${v === true ? "on" : ""}">Ja</button><button data-v="0" class="${v === false ? "on" : ""}">Nein</button><button data-v="" class="${v === null ? "on" : ""}">Weiß nicht</button></span></div>`;
  }

  function step3() {
    return `
      <h3>Ein paar kurze Fragen</h3>
      ${yn("verbrauch", "Wurden Heiz- und Warmwasserkosten nach deinem Verbrauch abgerechnet?", "Dann steht in der Abrechnung ein Verbrauchswert (Einheiten, kWh, m³) und ein Verteilschlüssel wie 70/30 oder 50/50.")}
      ${yn("fernablesbar", "Sind die Zähler an deinen Heizkörpern funkablesbar?", "Erkennbar daran, dass niemand mehr zum Ablesen in die Wohnung kommt.")}
      ${st.q.fernablesbar === true ? yn("info", "Bekommst du monatlich eine Verbrauchsinformation (per Brief, E-Mail oder App)?", "Pflicht seit 2022 bei funkablesbaren Zählern.") : ""}
      ${yn("schluessel", "Stehen bei jeder Position die Gesamtkosten des Hauses und der Verteilerschlüssel?", "z. B. „Grundsteuer 2.400 € · nach Wohnfläche · 62 von 480 m²“")}
      <div class="row mt-3" style="justify-content:space-between"><button class="btn" data-go="2">← Zurück</button><button class="btn btn-primary" data-go="4">Ergebnis anzeigen →</button></div>`;
  }

  function step4() {
    const r = analyze();
    const pro = S.isPro();
    const problems = r.f.filter((x) => x.lvl === "bad" || x.lvl === "warn");
    const ico = { bad: "❌", warn: "⚠️", ok: "✅", info: "📅" };
    return `
      <div class="grid grid-2">
        <div class="savings">
          <div style="opacity:.9">Mögliche Ersparnis</div>
          <div class="big">${eur(r.total)}</div>
          <div style="opacity:.9;font-size:.92rem">${problems.length ? `${problems.length} ${problems.length === 1 ? "möglicher Fehler" : "mögliche Fehler"} gefunden` : "Keine typischen Fehler gefunden 👍"}</div>
        </div>
        <div class="card" style="box-shadow:none">
          <h3>Was jetzt?</h3>
          ${problems.length ? `<p class="muted" style="font-size:.92rem">Erhebe schriftlich Einwände beim Vermieter und fordere die Belege an. Den unstrittigen Teil zahlst du, den strittigen hältst du zurück.</p>
            <button class="btn btn-primary btn-block" id="brief">✉ Widerspruch erstellen ${pro ? "" : '<span class="badge badge-pro" style="background:#fff;color:var(--accent)">PRO</span>'}</button>`
            : `<p class="muted mb-0" style="font-size:.92rem">Nach unseren Prüfungen sieht deine Abrechnung in Ordnung aus. Du hast trotzdem jederzeit das Recht, die Belege einzusehen.</p>`}
        </div>
      </div>
      <div class="mt-3">
        ${r.f.filter((x) => !x.pro).map((x) => `<div class="finding ${x.lvl === "info" ? "" : x.lvl}"><div class="ico">${ico[x.lvl]}</div><div><h4>${esc(x.title)}${x.save ? ` · <span style="white-space:nowrap">${eur(x.save)}</span>` : ""}</h4><p>${esc(x.text)}</p></div></div>`).join("")}
      </div>
      <h3 class="mt-3">Vergleich mit Durchschnittswerten ${pro ? "" : '<span class="badge badge-pro">PRO</span>'}</h3>
      ${!num(st.flaeche) ? `<p class="muted">Trage in Schritt 1 deine Wohnfläche ein, damit wir vergleichen können.</p>` : pro ? `
        ${r.f.filter((x) => x.pro).map((x) => `<div class="finding warn"><div class="ico">⚠️</div><div><h4>${esc(x.title)}</h4><p>${esc(x.text)}</p></div></div>`).join("")}
        <div class="table-wrap mt-1"><table class="table"><thead><tr><th>Position</th><th class="num">Dein Anteil</th><th class="num">€/m² · Monat</th><th class="num">Ø ca.</th><th>Einschätzung</th></tr></thead><tbody>
          ${r.plaus.map((x) => `<tr><td>${esc(x.p.art)}</td><td class="num">${eur(num(x.p.betrag))}</td><td class="num">${fmtNum(x.perM, 2)}</td><td class="num">${fmtNum(x.a.ref, 2)}</td><td><span class="badge ${x.ratio > 1.6 ? "badge-bad" : x.ratio > 1.2 ? "badge-warn" : "badge-ok"}">${x.ratio > 1.6 ? "deutlich höher" : x.ratio > 1.2 ? "etwas höher" : "normal"}</span></td></tr>`).join("")}
        </tbody></table></div>
        <p class="muted mt-1" style="font-size:.82rem">Gerundete bundesweite Orientierungswerte. Regionale Unterschiede und Energiepreise können große Abweichungen erklären.</p>`
      : `<div style="position:relative">
          ${r.plaus.slice(0, 3).map((x) => `<div class="finding locked"><div class="ico">⚠️</div><div><h4>${esc(x.p.art)}: ${fmtNum(x.perM, 2)} €/m²</h4><p>Vergleich mit dem Durchschnitt…</p></div></div>`).join("") || `<div class="finding locked"><div class="ico">⚠️</div><div><h4>Positionen im Vergleich</h4><p>…</p></div></div>`}
          <div style="position:absolute;inset:0;display:grid;place-items:center"><button class="btn btn-primary" id="unlock">🔓 ${r.plaus.length} Positionen vergleichen</button></div>
        </div>`}
      <div class="row mt-3"><button class="btn" data-go="3">← Zurück</button></div>`;
  }

  function bindStep(ed) {
    $$("[data-pos]", ed).forEach((s) => (s.onchange = () => {
      let v = s.value;
      if (v === "__custom") { v = prompt("Bezeichnung der Position (wie in deiner Abrechnung):") || ""; }
      st.pos[+s.dataset.pos].art = v; save(); rerender();
    }));
    $$("[data-delpos]", ed).forEach((b) => (b.onclick = () => { st.pos.splice(+b.dataset.delpos, 1); save(); rerender(); }));
    const ap = $("#addpos", ed); if (ap) ap.onclick = () => { st.pos.push({ id: uid(), art: "", betrag: "" }); save(); rerender(); };
    $$("[data-bind^='pos.']", ed).forEach((i) => i.addEventListener("input", () => { const s = $("#possum"); if (s) s.textContent = eur(st.pos.reduce((a, p) => a + num(p.betrag), 0)); }));
    $$(".yn", ed).forEach((g) => $$("button", g).forEach((b) => (b.onclick = () => { st.q[g.dataset.q] = b.dataset.v === "" ? null : b.dataset.v === "1"; save(); rerender(); })));
    const ul = $("#unlock", ed); if (ul) ul.onclick = () => S.openPaywall("Mit Pro siehst du für jede Position, ob sie im Vergleich auffällig hoch ist.");
    const br = $("#brief", ed); if (br) br.onclick = () => { if (S.requirePro("Mit Pro bekommst du ein fertig formuliertes Widerspruchsschreiben mit allen gefundenen Punkten.")) openBrief(); };
  }

  /* ---------- Widerspruch ---------- */
  function briefText() {
    const r = analyze();
    const points = r.f.filter((x) => x.point).map((x) => x.point);
    const nach = st.ergebnisTyp === "nach" ? num(st.ergebnis) : 0;
    const strittig = Math.min(nach, r.total);
    return { points, nach, strittig, r };
  }

  function openBrief() {
    S.modal(`
      <h2>Widerspruch erstellen</h2>
      <p class="muted" style="font-size:.9rem">Absender und Empfänger eintragen. Die Einwände übernehmen wir aus der Prüfung.</p>
      <div class="stack">
        <div class="field"><label>Dein Name</label><input data-b="me.name" value="${esc(st.me.name)}" /></div>
        <div class="field"><label>Deine Anschrift</label><input data-b="me.adresse" value="${esc(st.me.adresse)}" placeholder="Straße Nr., PLZ Ort" /></div>
        <div class="field"><label>Vermieter / Hausverwaltung</label><input data-b="vm.name" value="${esc(st.vm.name)}" /></div>
        <div class="field"><label>Anschrift Vermieter</label><input data-b="vm.adresse" value="${esc(st.vm.adresse)}" /></div>
        <div class="field"><label>Eigener Zusatz (optional)</label><textarea data-b="briefExtra" placeholder="z. B. weitere Punkte, die dir aufgefallen sind">${esc(st.briefExtra)}</textarea></div>
      </div>
      <button class="btn btn-primary btn-block mt-2" id="doprint">Als PDF / drucken</button>`, {
      onOpen(m, close) {
        $$("[data-b]", m).forEach((i) => (i.oninput = () => { S.setPath(st, i.dataset.b, i.value); save(); }));
        $("#doprint", m).onclick = () => { close(); printBrief(); };
      }
    });
  }

  function printBrief() {
    const { points, nach, strittig } = briefText();
    const jahr = (st.bis || "").slice(0, 4);
    const html = `
      <div style="font-size:9pt;color:#555">${[st.me.name, st.me.adresse].filter(Boolean).map(esc).join(" · ")}</div>
      <div style="margin:16px 0 26px">${esc(st.vm.name)}<br>${esc(st.vm.adresse).replace(/,\s*/g, "<br>")}</div>
      <div style="text-align:right">${dateDE(S.todayISO())}</div>
      <p style="margin-top:20px"><b>Einwendungen gegen die Betriebskostenabrechnung ${esc(jahr)} (Zeitraum ${dateDE(st.von)} – ${dateDE(st.bis)})</b></p>
      <p>Sehr geehrte Damen und Herren,</p>
      <p>Ihre Betriebskostenabrechnung für den oben genannten Zeitraum habe ich am ${dateDE(st.zugang)} erhalten. Nach Prüfung erhebe ich gemäß § 556 Abs. 3 Satz 5 BGB folgende Einwendungen:</p>
      <ol>${points.map((p) => `<li style="margin-bottom:6px">${esc(p)}</li>`).join("")}</ol>
      ${st.briefExtra ? `<p style="white-space:pre-wrap">${esc(st.briefExtra)}</p>` : ""}
      <p>Ich bitte Sie, mir gemäß § 259 BGB Einsicht in die Originalbelege zu gewähren, insbesondere in die Rechnungen, Verträge und Bescheide zu den genannten Positionen sowie die Aufstellung der Gesamtkosten und Verteilerschlüssel. Bitte nennen Sie mir hierfür zeitnah mögliche Termine.</p>
      ${nach ? `<p>Bis zur Klärung der Einwendungen und zur Gewährung der Belegeinsicht mache ich hinsichtlich der Nachforderung ${strittig && strittig < nach ? `in Höhe des strittigen Betrags von ${eur(strittig)} ` : ""}von meinem Zurückbehaltungsrecht Gebrauch.${strittig && strittig < nach ? ` Den unstrittigen Teil in Höhe von ${eur(nach - strittig)} überweise ich unter Vorbehalt.` : ""}</p>` : ""}
      <p>Ich bitte um eine korrigierte Abrechnung bzw. Ihre Stellungnahme bis zum <b>${(() => { const d = new Date(); d.setDate(d.getDate() + 28); return dateDE(d.toISOString().slice(0, 10)); })()}</b>.</p>
      <p style="margin-top:22px">Mit freundlichen Grüßen<br><br><br>${esc(st.me.name)}</p>`;
    S.printDoc(html, { title: `Widerspruch Nebenkostenabrechnung ${jahr}` });
  }

  render();
})();
