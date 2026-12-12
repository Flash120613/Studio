/* Minijob-Stundenzettel */
(function () {
  "use strict";
  const S = window.Studio;
  const { $, $$, esc, eur, num, round2, dateDE, uid, fmtNum } = S;
  const APP = "stundenzettel";
  const FREE_MAX = 1;
  const db = S.store(APP);

  // Mindestlohn (€/h) und Minijob-Grenze (€/Monat) je Jahr
  const RATES = {
    2024: { mw: 12.41, grenze: 538 },
    2025: { mw: 12.82, grenze: 556 },
    2026: { mw: 13.90, grenze: 603 },
    2027: { mw: 14.60, grenze: 633 }
  };
  const rate = (y) => RATES[y] || RATES[Math.max(...Object.keys(RATES).map(Number).filter((k) => k <= y))] || RATES[2026];
  const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

  S.init({
    appId: APP, root: "..", title: "Stundenzettel",
    features: ["Unbegrenzt viele Mitarbeiter", "PDF ohne Wasserzeichen", "Jahresübersicht mit Grenz-Prüfung", "CSV-Export fürs Lohnbüro", "Alle Monate auf einmal drucken"],
    onProChange: () => render()
  });

  let state = db.load({ emps: [], currentId: null, month: S.todayISO().slice(0, 7), arbeitgeber: { name: "", adresse: "" } });
  let form = { datum: S.todayISO(), von: "", bis: "", pause: "0", notiz: "" };
  let timer = null;
  const save = () => db.save(state);
  const cur = () => state.emps.find((e) => e.id === state.currentId) || null;

  /* ---------- Zeitrechnung ---------- */
  const toMin = (t) => { if (!t) return null; const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const hm = (min) => { const sgn = min < 0 ? "-" : ""; min = Math.abs(Math.round(min)); return `${sgn}${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`; };
  function duration(e) {
    const a = toMin(e.von), b = toMin(e.bis);
    if (a === null || b === null) return 0;
    let d = b - a; if (d < 0) d += 1440;
    return Math.max(0, d - num(e.pause));
  }
  function checks(e) {
    const d = duration(e), p = num(e.pause), w = [];
    if (d > 600) w.push("mehr als 10 Std. (§ 3 ArbZG)");
    if (d > 540 && p < 45) w.push("ab 9 Std. mind. 45 Min. Pause");
    else if (d > 360 && p < 30) w.push("ab 6 Std. mind. 30 Min. Pause");
    if (e.erfasst && e.datum) {
      const late = (new Date(e.erfasst) - new Date(e.datum + "T23:59:59")) / 86400000;
      if (late > 7) w.push("später als 7 Tage nachgetragen");
    }
    return w;
  }
  function monthData(emp, ym) {
    const es = emp.entries.filter((e) => e.datum.startsWith(ym)).sort((a, b) => (a.datum + a.von).localeCompare(b.datum + b.von));
    const min = es.reduce((s, e) => s + duration(e), 0);
    const y = +ym.slice(0, 4);
    const r = rate(y);
    const lohn = num(emp.lohn);
    const verdienst = round2(min / 60 * lohn);
    return { es, min, verdienst, grenze: r.grenze, mw: r.mw, lohn, restMin: lohn ? Math.max(0, (r.grenze - verdienst) / lohn * 60) : 0 };
  }
  const shiftMonth = (ym, d) => { const [y, m] = ym.split("-").map(Number); const dt = new Date(y, m - 1 + d, 1); return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`; };
  const monthLabel = (ym) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
  const nowHM = () => new Date().toTimeString().slice(0, 5);

  /* ---------- Render ---------- */
  function renderList() {
    const ul = $("#list");
    ul.innerHTML = state.emps.length ? state.emps.map((e) => `<li><button data-id="${e.id}" class="${e.id === state.currentId ? "active" : ""}"><span>${e.running ? "🟢 " : ""}${esc(e.name || "Ohne Namen")}</span><small>${e.lohn ? eur(num(e.lohn)) + "/h" : ""}</small></button></li>`).join("")
      : `<li class="muted" style="font-size:.9rem;padding:6px 10px">Noch niemand angelegt</li>`;
    $$("button[data-id]", ul).forEach((b) => (b.onclick = () => { state.currentId = b.dataset.id; save(); render(); }));
  }

  function render() {
    renderList();
    clearInterval(timer);
    const emp = cur(); const ed = $("#editor");
    if (!emp) {
      ed.innerHTML = `<div class="card empty"><div class="big">⏱️</div><h3>Lege den ersten Mitarbeiter an</h3><p>Name und Stundenlohn reichen. Danach kannst du sofort Zeiten erfassen.</p>
        <div class="row" style="justify-content:center"><button class="btn btn-primary" id="first">Mitarbeiter anlegen</button><button class="btn" id="example">Beispiel ansehen</button></div></div>`;
      $("#first", ed).onclick = addEmp; $("#example", ed).onclick = loadExample;
      return;
    }
    const ym = state.month;
    const md = monthData(emp, ym);
    const pro = S.isPro();
    const pct = md.grenze ? md.verdienst / md.grenze * 100 : 0;
    const lohnLow = md.lohn && md.lohn < md.mw;
    const isMinijob = emp.art !== "kein";

    ed.innerHTML = `
      <div class="card">
        <div class="grid grid-4">
          <div class="field" style="grid-column: span 2"><label>Name</label><input data-bind="name" value="${esc(emp.name)}" /></div>
          <div class="field"><label>Stundenlohn (€)</label><input data-bind="lohn" class="num" inputmode="decimal" value="${esc(emp.lohn)}" data-rr /></div>
          <div class="field"><label>Art</label><select data-bind="art" data-rr>
            <option value="gewerblich" ${emp.art === "gewerblich" ? "selected" : ""}>Minijob (gewerblich)</option>
            <option value="haushalt" ${emp.art === "haushalt" ? "selected" : ""}>Minijob im Privathaushalt</option>
            <option value="kein" ${emp.art === "kein" ? "selected" : ""}>Kein Minijob (nur Zeiterfassung)</option></select></div>
        </div>
        ${lohnLow ? `<div class="alert alert-bad mt-1"><strong>Unter Mindestlohn</strong>Der Stundenlohn liegt unter dem gesetzlichen Mindestlohn von ${eur(md.mw)} (${ym.slice(0, 4)}).</div>` : ""}
      </div>

      <div class="card" id="stamp">
        ${emp.running ? `<div class="row-between"><div><div class="muted" style="font-size:.85rem">Arbeitet seit ${esc(emp.running.von)} Uhr</div><div class="live" id="live">0:00</div></div>
          <button class="btn btn-primary btn-lg" id="stop">■ Arbeitsende</button></div>`
        : `<div class="row-between"><div><strong>Stempeluhr</strong><div class="muted" style="font-size:.88rem">Beginn und Ende per Knopfdruck. Ideal auf dem Handy am Arbeitsplatz.</div></div>
          <button class="btn btn-primary btn-lg" id="start">▶ Arbeitsbeginn jetzt</button></div>`}
      </div>

      <div class="card">
        <div class="row-between mb-2">
          <div class="month-nav"><button class="btn btn-sm" id="prev">‹</button><strong>${monthLabel(ym)}</strong><button class="btn btn-sm" id="next">›</button></div>
          <div class="row">
            <button class="btn btn-sm" id="copyweek" title="Einträge der Vorwoche eine Woche später erneut anlegen">↻ Vorwoche übernehmen</button>
            <button class="btn btn-sm btn-primary" id="print">Stundenzettel drucken / PDF</button>
          </div>
        </div>
        ${isMinijob ? `<div class="grid grid-4 mb-2">
          <div class="stat"><div class="stat-label">Stunden</div><div class="stat-value">${hm(md.min)}</div></div>
          <div class="stat"><div class="stat-label">Verdienst</div><div class="stat-value">${eur(md.verdienst)}</div></div>
          <div class="stat ${pct > 100 ? "neg" : ""}"><div class="stat-label">Minijob-Grenze</div><div class="stat-value">${eur(md.grenze)}</div></div>
          <div class="stat ${pct > 100 ? "neg" : "pos"}"><div class="stat-label">Noch möglich</div><div class="stat-value">${md.lohn ? hm(md.restMin) + " h" : "–"}</div></div>
        </div>
        <div class="gauge ${pct > 100 ? "over" : pct > 85 ? "near" : ""}"><span style="width:${Math.min(100, pct)}%"></span></div>
        <div class="muted mt-1" style="font-size:.85rem">${fmtNum(pct, 0)} % der Grenze ausgeschöpft${pct > 100 ? ` · <b style="color:var(--bad)">Grenze um ${eur(md.verdienst - md.grenze)} überschritten.</b> Nur in max. 2 Monaten pro Jahr und nur unvorhersehbar zulässig.` : ""}</div>`
        : `<div class="grid grid-2 mb-2"><div class="stat"><div class="stat-label">Stunden</div><div class="stat-value">${hm(md.min)}</div></div><div class="stat"><div class="stat-label">Verdienst</div><div class="stat-value">${eur(md.verdienst)}</div></div></div>`}

        <form id="entry" class="card mt-2" style="box-shadow:none;background:var(--surface-2)">
          <div class="entry-grid">
            <div class="field"><label>Datum</label><input type="date" name="datum" value="${esc(form.datum)}" required /></div>
            <div class="field"><label>Beginn</label><input type="time" name="von" value="${esc(form.von)}" required /></div>
            <div class="field"><label>Ende</label><input type="time" name="bis" value="${esc(form.bis)}" required /></div>
            <div class="field"><label>Pause (Min.)</label><input name="pause" class="num" inputmode="numeric" value="${esc(form.pause)}" /></div>
            <div class="field wide"><label>Notiz</label><input name="notiz" value="${esc(form.notiz)}" placeholder="optional, z. B. Inventur" /></div>
            <button class="btn btn-primary" type="submit">Eintragen</button>
          </div>
        </form>

        ${md.es.length ? `<div class="table-wrap mt-2"><table class="table">
          <thead><tr><th>Datum</th><th>Beginn</th><th>Ende</th><th class="num">Pause</th><th class="num">Dauer</th><th>Notiz</th><th></th></tr></thead>
          <tbody>${md.es.map((e) => { const w = checks(e); return `<tr>
            <td class="nowrap">${WD[new Date(e.datum + "T12:00").getDay()]}, ${dateDE(e.datum)}</td>
            <td><input type="time" data-e="${e.id}" data-f="von" value="${esc(e.von)}" style="width:110px" /></td>
            <td><input type="time" data-e="${e.id}" data-f="bis" value="${esc(e.bis)}" style="width:110px" /></td>
            <td class="num"><input data-e="${e.id}" data-f="pause" value="${esc(e.pause)}" class="num" style="width:70px" /></td>
            <td class="num"><b>${hm(duration(e))}</b></td>
            <td>${esc(e.notiz)}${w.length ? `<div>${w.map((x) => `<span class="badge badge-warn">⚠ ${esc(x)}</span>`).join(" ")}</div>` : ""}</td>
            <td><button class="icon-btn" data-del="${e.id}">🗑</button></td></tr>`; }).join("")}</tbody>
          <tfoot><tr><td colspan="4">Summe ${monthLabel(ym)}</td><td class="num">${hm(md.min)}</td><td colspan="2"></td></tr></tfoot>
        </table></div>` : `<div class="empty">Noch keine Einträge im ${monthLabel(ym)}.</div>`}
      </div>

      <div class="card">
        <div class="row-between"><h3 class="mb-0">Jahresübersicht ${ym.slice(0, 4)} ${pro ? "" : '<span class="badge badge-pro">PRO</span>'}</h3>
          <div class="row">${pro ? `<button class="btn btn-sm" id="csv">CSV-Export</button><button class="btn btn-sm" id="printyear">Alle Monate drucken</button>` : `<button class="btn btn-sm" data-pw>Freischalten</button>`}</div></div>
        ${pro ? yearView(emp, +ym.slice(0, 4)) : `<p class="muted mt-1 mb-0">Sieh auf einen Blick, in welchen Monaten die Grenze überschritten wurde und ob der Jahresverdienst im Rahmen bleibt. Das ist wichtig für die Prüfung durch die Rentenversicherung.</p>`}
      </div>

      <div class="card">
        <h3>Arbeitgeber (für den Ausdruck)</h3>
        <div class="grid grid-2">
          <div class="field"><label>Name / Firma</label><input data-ag="name" value="${esc(state.arbeitgeber.name)}" /></div>
          <div class="field"><label>Anschrift</label><input data-ag="adresse" value="${esc(state.arbeitgeber.adresse)}" /></div>
        </div>
        <div class="row mt-2"><button class="btn btn-sm btn-danger" id="delemp">Mitarbeiter löschen</button></div>
      </div>`;

    bind(ed, emp);
    if (emp.running) {
      const tick = () => { const l = $("#live"); if (!l) return; const start = new Date(emp.running.datum + "T" + emp.running.von); l.textContent = hm((Date.now() - start) / 60000); };
      tick(); timer = setInterval(tick, 15000);
    }
  }

  function yearView(emp, y) {
    const months = Array.from({ length: 12 }, (_, i) => monthData(emp, `${y}-${String(i + 1).padStart(2, "0")}`));
    const total = round2(months.reduce((s, m) => s + m.verdienst, 0));
    const max = Math.max(...months.map((m) => Math.max(m.verdienst, m.grenze)), 1);
    const over = months.filter((m) => m.verdienst > m.grenze).length;
    const yearLimit = months.reduce((s, m) => s + m.grenze, 0);
    return `
      <div class="year-grid mt-2">${months.map((m) => `<div class="bar ${m.verdienst > m.grenze ? "over" : ""}" style="height:${m.verdienst / max * 100}%" title="${eur(m.verdienst)}"></div>`).join("")}</div>
      <div class="year-labels">${MONTHS.map((m) => `<span>${m.slice(0, 3)}</span>`).join("")}</div>
      <div class="grid grid-3 mt-2">
        <div class="stat"><div class="stat-label">Jahresverdienst</div><div class="stat-value">${eur(total)}</div></div>
        <div class="stat"><div class="stat-label">Jahresgrenze (12 × Monatsgrenze)</div><div class="stat-value">${eur(yearLimit)}</div></div>
        <div class="stat ${over > 2 ? "neg" : ""}"><div class="stat-label">Monate über Grenze</div><div class="stat-value">${over} / 2 erlaubt</div></div>
      </div>
      ${over > 2 || total > yearLimit ? `<div class="alert alert-bad mt-1"><strong>Minijob-Status gefährdet</strong>Die Grenze wurde öfter als zweimal überschritten bzw. der Jahresverdienst liegt über der Jahresgrenze. Bitte kläre das mit der Minijob-Zentrale oder dem Lohnbüro.</div>` : ""}`;
  }

  function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }

  function bind(ed, emp) {
    S.bind(ed, emp, { onInput: () => { save(); renderList(); }, onChange: (p, el) => { save(); if (el.hasAttribute("data-rr")) rerender(); } });
    $$("[data-ag]", ed).forEach((i) => (i.oninput = () => { state.arbeitgeber[i.dataset.ag] = i.value; save(); }));
    $("#prev", ed).onclick = () => { state.month = shiftMonth(state.month, -1); save(); rerender(); };
    $("#next", ed).onclick = () => { state.month = shiftMonth(state.month, 1); save(); rerender(); };
    const f = $("#entry", ed);
    f.oninput = () => { const fd = new FormData(f); for (const [k, v] of fd) form[k] = v; };
    f.onsubmit = (e) => {
      e.preventDefault(); f.oninput();
      const en = { id: uid(), datum: form.datum, von: form.von, bis: form.bis, pause: form.pause || "0", notiz: form.notiz, erfasst: new Date().toISOString() };
      if (!duration(en)) return S.toast("Bitte Beginn und Ende prüfen");
      emp.entries.push(en);
      if (!en.datum.startsWith(state.month)) state.month = en.datum.slice(0, 7);
      // nächster Tag vorschlagen, Zeiten behalten
      const d = new Date(form.datum + "T12:00"); d.setDate(d.getDate() + 1); form.datum = d.toISOString().slice(0, 10); form.notiz = "";
      save(); rerender(); S.toast(`${hm(duration(en))} Std. eingetragen`);
    };
    $$("[data-e]", ed).forEach((i) => (i.onchange = () => { const en = emp.entries.find((x) => x.id === i.dataset.e); en[i.dataset.f] = i.value; save(); rerender(); }));
    $$("[data-del]", ed).forEach((b) => (b.onclick = () => { emp.entries = emp.entries.filter((x) => x.id !== b.dataset.del); save(); rerender(); }));
    const st = $("#start", ed); if (st) st.onclick = () => { emp.running = { datum: S.todayISO(), von: nowHM() }; save(); rerender(); S.toast("Arbeitsbeginn " + emp.running.von + " erfasst"); };
    const sp = $("#stop", ed); if (sp) sp.onclick = () => {
      const r = emp.running; const en = { id: uid(), datum: r.datum, von: r.von, bis: nowHM(), pause: "0", notiz: "", erfasst: new Date().toISOString() };
      let d = toMin(en.bis) - toMin(en.von); if (d < 0) d += 1440;
      if (d < 1) { delete emp.running; save(); rerender(); return S.toast("Weniger als 1 Minute – nichts gespeichert"); }
      en.pause = d > 585 ? "45" : d > 390 ? "30" : "0"; // gesetzliche Mindestpause vorschlagen
      emp.entries.push(en); delete emp.running; state.month = en.datum.slice(0, 7); save(); rerender();
      S.toast(`Arbeitsende erfasst: ${hm(duration(en))} Std.${en.pause !== "0" ? ` (inkl. ${en.pause} Min. Pause abgezogen)` : ""}`);
    };
    $("#copyweek", ed).onclick = () => {
      // letzte 7 Tage mit Einträgen finden und eine Woche später anlegen
      const sorted = [...emp.entries].sort((a, b) => b.datum.localeCompare(a.datum));
      if (!sorted.length) return S.toast("Noch keine Einträge zum Übernehmen");
      const last = new Date(sorted[0].datum + "T12:00"); const from = new Date(last); from.setDate(from.getDate() - 6);
      const iso = (d) => d.toISOString().slice(0, 10);
      const week = emp.entries.filter((e) => e.datum >= iso(from) && e.datum <= iso(last));
      week.forEach((e) => { const d = new Date(e.datum + "T12:00"); d.setDate(d.getDate() + 7); emp.entries.push({ ...e, id: uid(), datum: iso(d), erfasst: new Date().toISOString() }); });
      state.month = iso(new Date(last.getTime() + 7 * 864e5)).slice(0, 7);
      save(); rerender(); S.toast(`${week.length} Einträge für die Folgewoche angelegt – bitte prüfen`);
    };
    $("#print", ed).onclick = () => printMonths(emp, [state.month]);
    const pw = $("[data-pw]", ed); if (pw) pw.onclick = () => S.openPaywall();
    const csv = $("#csv", ed); if (csv) csv.onclick = () => exportCSV(emp);
    const py = $("#printyear", ed); if (py) py.onclick = () => {
      const y = state.month.slice(0, 4);
      printMonths(emp, Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`).filter((m) => monthData(emp, m).es.length));
    };
    $("#delemp", ed).onclick = async () => {
      if (!(await S.confirmDialog(`${emp.name || "Mitarbeiter"} mit allen Zeiten löschen? Aufzeichnungen müssen 2 Jahre aufbewahrt werden. Drucke sie vorher aus.`))) return;
      state.emps = state.emps.filter((x) => x.id !== emp.id); state.currentId = state.emps[0]?.id || null; save(); render();
    };
  }

  function exportCSV(emp) {
    const rows = [["Mitarbeiter", "Datum", "Beginn", "Ende", "Pause (Min.)", "Dauer (Std.)", "Notiz"]];
    [...emp.entries].sort((a, b) => a.datum.localeCompare(b.datum)).forEach((e) => rows.push([emp.name, dateDE(e.datum), e.von, e.bis, e.pause, (duration(e) / 60).toFixed(2).replace(".", ","), e.notiz]));
    S.download(`stundenzettel-${(emp.name || "mitarbeiter").replace(/\W+/g, "-")}.csv`, S.toCSV(rows), "text/csv;charset=utf-8");
  }

  function printMonths(emp, months) {
    const pro = S.isPro();
    const html = months.map((ym, idx) => {
      const md = monthData(emp, ym);
      return `<div style="${idx ? "break-before:page;" : ""}">
        <h1>Stundenzettel ${monthLabel(ym)}</h1>
        <div class="meta">
          <div><b>Arbeitnehmer/in:</b> ${esc(emp.name)}</div>
          <div><b>Arbeitgeber:</b> ${esc(state.arbeitgeber.name)}${state.arbeitgeber.adresse ? ", " + esc(state.arbeitgeber.adresse) : ""}</div>
          <div><b>Beschäftigung:</b> ${{ gewerblich: "Geringfügige Beschäftigung (Minijob)", haushalt: "Minijob im Privathaushalt", kein: "Arbeitszeitnachweis" }[emp.art || "gewerblich"]}</div>
          <div><b>Stundenlohn:</b> ${eur(md.lohn)}</div>
        </div>
        <table class="table mt-1"><thead><tr><th>Tag</th><th>Datum</th><th>Beginn</th><th>Ende</th><th class="num">Pause</th><th class="num">Dauer</th><th>Bemerkung</th></tr></thead><tbody>
          ${md.es.map((e) => `<tr><td>${WD[new Date(e.datum + "T12:00").getDay()]}</td><td>${dateDE(e.datum)}</td><td>${esc(e.von)}</td><td>${esc(e.bis)}</td><td class="num">${num(e.pause) ? esc(e.pause) + " Min." : "–"}</td><td class="num">${hm(duration(e))}</td><td>${esc(e.notiz)}</td></tr>`).join("") || `<tr><td colspan="7">Keine Arbeitszeiten erfasst.</td></tr>`}
        </tbody><tfoot>
          <tr><td colspan="5">Gesamtstunden</td><td class="num">${hm(md.min)}</td><td></td></tr>
          <tr><td colspan="5">Verdienst (${fmtNum(md.min / 60)} Std. × ${eur(md.lohn)})</td><td class="num">${eur(md.verdienst)}</td><td></td></tr>
        </tfoot></table>
        ${emp.art !== "kein" ? `<p style="font-size:9pt;margin-top:8px">Minijob-Grenze ${monthLabel(ym)}: ${eur(md.grenze)} · gesetzlicher Mindestlohn: ${eur(md.mw)}/Std.</p>` : ""}
        <p style="font-size:9pt">${emp.art === "gewerblich" ? "Aufzeichnung der Arbeitszeit gemäß § 17 Mindestlohngesetz (MiLoG). Aufbewahrungsfrist: 2 Jahre." : "Arbeitszeitnachweis."} Die Richtigkeit der Angaben wird bestätigt.</p>
        <div class="sig"><div>Datum, Unterschrift Arbeitnehmer/in</div><div>Datum, Unterschrift Arbeitgeber</div></div>
      </div>`;
    }).join("");
    S.printDoc(html, { watermark: !pro, title: `Stundenzettel ${emp.name} ${months.length === 1 ? monthLabel(months[0]) : months[0].slice(0, 4)}` });
  }

  function addEmp() {
    if (!S.isPro() && state.emps.length >= FREE_MAX) return S.openPaywall("Die kostenlose Version umfasst einen Mitarbeiter. Mit Pro verwaltest du beliebig viele.");
    const e = { id: uid(), name: "", lohn: String(rate(new Date().getFullYear()).mw).replace(".", ","), art: "gewerblich", entries: [] };
    state.emps.push(e); state.currentId = e.id; save(); render();
    setTimeout(() => { const n = $('[data-bind="name"]'); if (n) n.focus(); }, 30);
  }

  function loadExample() {
    const ym = state.month;
    const e = { id: uid(), name: "Jana Beispiel", lohn: "14,50", art: "gewerblich", entries: [] };
    const [y, m] = ym.split("-").map(Number);
    for (let d = 1; d <= 28; d++) {
      const dt = new Date(y, m - 1, d); const wd = dt.getDay();
      const iso = `${ym}-${String(d).padStart(2, "0")}`;
      if (wd === 2 || wd === 4) e.entries.push({ id: uid(), datum: iso, von: "16:00", bis: "19:00", pause: "0", notiz: "", erfasst: iso + "T19:05:00" });
      if (wd === 6 && d < 15) e.entries.push({ id: uid(), datum: iso, von: "09:00", bis: d < 8 ? "15:30" : "13:00", pause: "0", notiz: d < 8 ? "Inventur" : "Samstagsdienst", erfasst: iso + "T15:40:00" });
    }
    state.arbeitgeber = { name: "Café Sonnenschein", adresse: "Marktplatz 3, 12345 Musterstadt" };
    state.emps.push(e); state.currentId = e.id; save(); render();
    S.toast("Beispiel geladen");
  }

  $("#btn-new").onclick = addEmp;
  $("#btn-backup").onclick = () => S.exportBackup(APP, state);
  $("#btn-restore").onclick = () => S.importBackup(APP, (d) => { state = d; save(); render(); });
  if (!state.currentId && state.emps.length) state.currentId = state.emps[0].id;
  render();
})();
