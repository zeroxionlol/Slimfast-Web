"use strict";
(() => {
  const C = window.Core, N = window.Native;
  const $ = id => document.getElementById(id);
  const nf = n => Math.round(n).toLocaleString("de-DE");
  const kgf = n => n.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const cnt = n => n.toLocaleString("de-DE", { maximumFractionDigits: 2 });
  // Einheit der Anzeige: SmartPoints oder Kalorien. Gespeichert wird immer beides.
  const pts = () => state.unit !== "kcal";
  const unit = n => !pts() ? "kcal" : Math.abs(n) === 1 ? "Punkt" : "Punkte";
  const amount = n => nf(n) + " " + unit(n);
  const goalNow = () => pts() ? C.budget(state) : state.goal;
  // "Noch 5 Punkte übrig", "3 Punkte aus dem Wochenextra" oder "3 Punkte über dem Ziel"
  const viaExtra = (left, st, key) => pts() && left < 0 && st.extra > 0 && C.extraLeft(st, key) >= 0;
  const leftText = (left, st, key, word) => left >= 0 ? `${word} ${amount(left)} übrig` : amount(-left) + (viaExtra(left, st, key) ? " aus dem Wochenextra" : " über dem Ziel");
  const val = t => pts() ? t.points : t.kcal;
  const photoUrl = id => N.photoUrl ? N.photoUrl(id) : "photo/" + id;
  const today = () => C.dayKey(new Date());

  // ---------- Zustand ----------
  let state, view = "today", shown = today(), lastToday = shown;
  try { state = C.restore(N.load()); }
  catch (e) { N.quarantine(); state = C.emptyState(); setTimeout(() => toast("Das Tagebuch war nicht lesbar. Eine Kopie wurde aufgehoben."), 400); }
  const save = () => { if (!N.save(JSON.stringify(state))) toast("Speichern fehlgeschlagen. Ist der Speicher voll?"); };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // ---------- kleine Helfer ----------
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) e[k] = v;
      else if (k === "class") e.className = v;
      else if (k === "value") e.value = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    e.append(...kids.flat().filter(x => x != null && x !== false));
    return e;
  }
  const SVG = "http://www.w3.org/2000/svg";
  function s(tag, props, ...kids) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(props || {})) e.setAttribute(k, v);
    e.append(...kids);
    return e;
  }
  const ICONS = {
    cam: "M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
    img: "M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h.01",
    pen: "M4 20l1-4L16.5 4.500l3 3L8 19zM14 7l3 3",
    left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7", x: "M6 6l12 12M18 6L6 18",
    plate: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    chart: "M5 20v-7M12 20V5M19 20v-10",
    gear: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
    step: "M5 17c0-4 1-5 1-8 0-2 1-4 2.500-4S11 7 11 9c0 3-1 4-1 6v2zM5 20h5M14 13c0-2-1-3-1-6 0-2 1-4 2.500-4S18 5 18 7c0 3 1 4 1 8h-5zM14 18h5",
    trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"
  };
  const icon = n => s("svg", { class: "i", viewBox: "0 0 24 24", "aria-hidden": "true" }, s("path", { d: ICONS[n] }));
  const iconBtn = (n, label, onclick, disabled) => h("button", { class: "icon", "aria-label": label, onclick, disabled }, icon(n));

  let toastTimer;
  function toast(text, action, fn) {
    const t = $("toast");
    t.replaceChildren(h("span", {}, text));
    if (action) t.append(h("button", { onclick: () => { t.classList.remove("on"); fn(); } }, action));
    t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("on"), action ? 6000 : 3500);
  }
  function dayName(k, long) {
    if (k === today()) return "Heute";
    if (k === C.addDays(today(), -1)) return "Gestern";
    return C.parseDay(k).toLocaleDateString("de-DE", { weekday: long ? "long" : "short" });
  }
  const dayDate = k => C.parseDay(k).toLocaleDateString("de-DE", { day: "numeric", month: "long" });

  // ---------- Hauptansichten ----------
  function render() {
    const body = view === "today" ? todayView() : view === "history" ? historyView() : settingsView();
    const old = document.querySelector("main"), top = old && old.dataset.view === view ? old.scrollTop : 0;
    const main = h("main", { "data-view": view }, h("div", { class: "wrap" }, body.content));
    $("app").replaceChildren(body.header, main, h("nav", {},
      h("button", { class: "tab", "aria-current": String(view === "today"), onclick: () => { shown = today(); go("today"); } }, icon("plate"), "Heute"),
      h("button", { class: "shoot", onclick: shoot }, icon("cam"), "Foto"),
      h("button", { class: "tab", "aria-current": String(view === "history"), onclick: () => go("history") }, icon("chart"), "Verlauf")));
    main.scrollTop = top;
  }
  function go(v) { view = v; render(); }
  function goKey() { go("settings"); $("keycard").scrollIntoView(); }

  function plate(d) {
    const R = 100, U = 2 * Math.PI * R, eaten = pts() ? d.points : d.eaten, left = pts() ? d.pointsLeft : d.left, scale = Math.max(goalNow(), eaten), extra = viaExtra(left, state, shown), over = left < 0 && !extra;
    const svg = s("svg", { viewBox: "0 0 240 240", "aria-hidden": "true" },
      s("circle", { cx: 120, cy: 120, r: 117, fill: "var(--plate)" }),
      s("circle", { cx: 120, cy: 120, r: R, fill: "none", stroke: "var(--rim)", "stroke-width": 24 }),
      s("circle", { cx: 120, cy: 120, r: 78, fill: "none", stroke: "var(--rim)", "stroke-width": 1.5 }));
    let pos = 0;
    d.meals.forEach((m, i) => {
      const len = val(C.totals(m)) / scale * U;
      if (len > 0) svg.append(s("circle", {
        class: "seg", cx: 120, cy: 120, r: R, fill: "none", stroke: `var(--c${i % 6})`, "stroke-width": 24,
        "stroke-dasharray": `${Math.max(len - 3, 1.5)} ${U}`, "stroke-dashoffset": -pos, transform: "rotate(-90 120 120)"
      }));
      pos += len;
    });
    return h("div", { class: "plate" + (over ? " over" : "") }, svg,
      h("div", { class: "mid" }, h("div", { class: "num" }, nf(Math.abs(left))), h("div", { class: "lbl" }, extra ? "vom Wochenextra" : unit(left) + (over ? " über dem Ziel" : " übrig"))));
  }

  function todayView() {
    const d = C.day(state, shown), isToday = shown === today();
    const header = h("header", {},
      h("div", {}, h("h1", {}, dayName(shown, true)), h("div", { class: "soft small" }, dayDate(shown))),
      iconBtn("left", "Vorheriger Tag", () => { shown = C.addDays(shown, -1); render(); }),
      iconBtn("right", "Nächster Tag", () => { shown = C.addDays(shown, 1); render(); }, isToday),
      iconBtn("gear", "Einstellungen", () => go("settings")));
    const list = h("section", { class: "card list" },
      h("div", { class: "head" }, h("h2", {}, "Gegessen")),
      d.meals.length ? d.meals.map((m, i) => mealRow(m, i))
        : h("p", { class: "empty" }, isToday ? "Noch nichts eingetragen. Fotografiere deine nächste Mahlzeit und prüfe kurz die Schätzung." : "An diesem Tag ist nichts eingetragen."),
      h("div", { class: "two" },
        h("button", { class: "ghost", onclick: pick }, icon("img"), "Galerie"),
        h("button", { class: "ghost", onclick: () => openDraft({ mode: "text" }) }, icon("pen"), "Eintippen")));
    return {
      header, content: [
        !state.profile && !state.meals.length && h("button", { class: "notice go", onclick: () => go("settings") }, icon("gear"), h("span", {}, "Stimm das Tagesziel auf dich ab: Alter, Größe und Gewicht eingeben")),
        !N.hasKey() && h("button", { class: "notice", onclick: goKey }, icon("cam"), h("span", {}, "Für die Fotoerkennung fehlt noch dein Gemini-Schlüssel. Jetzt einrichten")),
        h("div", { class: "cols" },
          h("section", {}, plate(d), h("p", { class: "facts" }, pts() && [h("b", {}, nf(d.points)), ` von ${nf(goalNow())} Punkten verbraucht`, h("br"), state.extra > 0 && ["Wochenextra: noch ", h("b", {}, nf(Math.max(0, C.extraLeft(state, shown)))), ` von ${state.extra}`, h("br")]].flat(), h("b", {}, nf(d.eaten)), ` von ${nf(state.goal)} kcal${pts() ? "" : " gegessen"}`, pts() ? ", " : h("br"), h("b", {}, nf(d.protein) + " g"), " Eiweiß"), stepsRow()),
          list)]
    };
  }
  // ---------- Schritte (Android, aus Health Connect) ----------
  const stepsState = () => N.stepsState ? N.stepsState() : "none";
  function stepsRow() {
    const st = stepsState(), n = state.steps[shown];
    if (st === "none" || state.stepsOff) return null;
    if (st === "ask") return shown === today() && h("div", { class: "steps ask" }, h("button", { class: "link", onclick: () => N.askSteps() }, icon("step"), "Schritte anzeigen"),
      iconBtn("x", "Schritte ausblenden", () => { state.stepsOff = true; save(); render(); toast("Du findest die Schritte in den Einstellungen."); }));
    if (n == null) return null;
    return h("div", { class: "steps" }, icon("step"), h("div", {},
      h("div", {}, h("b", {}, nf(n)), ` von ${nf(state.stepGoal)} Schritten`),
      h("div", { class: "track2", "aria-hidden": "true" }, h("i", { style: `width:${Math.min(100, n / state.stepGoal * 100)}%` }))));
  }
  function refreshSteps() { if (stepsState() === "ok" && !state.stepsOff) N.readSteps(); }
  window.onSteps = days => {
    if (!days || !C.mergeSteps(state, days, today())) return;
    save();
    // Nicht neu zeichnen, solange jemand tippt oder eine Mahlzeit offen ist.
    if (!draft && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) render();
  };
  window.onStepsPermission = ok => {
    if (ok) { state.stepsOff = false; save(); refreshSteps(); if (!draft) render(); toast("Schritte sind verbunden."); }
    else toast("Ohne Freigabe kann Slimfast keine Schritte lesen.", "Health Connect", () => N.openHealth());
  };

  function thumb(m) {
    if (!m.photo) return h("span", { class: "thumb" }, icon("plate"));
    const img = h("img", { class: "thumb", src: photoUrl(m.photo), alt: "" });
    img.onerror = () => img.replaceWith(h("span", { class: "thumb" }, icon("plate")));
    return img;
  }
  function mealRow(m, i) {
    const time = new Date(m.ts).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    return h("button", { class: "meal", onclick: () => openDraft(Object.assign(JSON.parse(JSON.stringify(m)), { editing: m.id })) },
      thumb(m),
      h("span", { class: "t" }, h("b", {}, (m.count || 1) !== 1 ? `${cnt(m.count)} × ${m.name}` : m.name), h("span", { class: "soft small" }, h("i", { class: "dot", style: `background:var(--c${i % 6})` }), time)),
      h("span", { class: "num" }, nf(val(C.totals(m)))));
  }

  // ---------- Mahlzeit erfassen ----------
  let draft = null, token = 0, parked = null;
  function shoot() { remember(); N.takePhoto(); }
  function pick() { remember(); N.pickPhoto(); }
  // Tag merken, für den fotografiert wird, auch wenn Android die App zwischendurch beendet.
  function remember() { state.target = view === "today" ? shown : today(); save(); }

  window.onPhoto = () => {
    const id = N.takePending();
    if (!id) return;
    openDraft({ mode: "photo", photo: id, day: state.target || today() });
    analyze();
  };
  window.onPhotoError = code => toast({
    no_camera: "Keine Kamera-App gefunden.", no_gallery: "Keine Galerie-App gefunden."
  }[code] || "Das Foto ließ sich nicht öffnen. Versuch es noch einmal.");

  function openDraft(d) {
    parked = null;
    draft = Object.assign({ name: "", items: [], share: 1, count: 1, shown: 1, note: "", day: view === "today" ? shown : today() }, d);
    // Eine selbst gewählte Anzahl bleibt auch beim Neuschätzen stehen.
    if (draft.editing && draft.count !== draft.shown) draft.counted = true;
    if (draft.mode === "text" && !draft.items.length) draft.items = [{ name: "", grams: 0, kcal: 0, protein: 0 }];
    keepDraft(); renderSheet();
  }
  function keepDraft() { state.draft = draft; save(); }
  function closeDraft(quiet) {
    const old = draft;
    draft = null; token++; keepDraft();
    $("sheet").hidden = true; $("app").inert = false; render();
    if (!quiet && old && !old.editing && (old.photo || old.note || old.items.some(i => i.kcal)))
      toast("Nicht eingetragen.", "Zurückholen", () => { old.busy = false; openDraft(old); });
  }

  let calls = 0; const waiting = new Map();
  window.onGemini = (id, status, body) => { const f = waiting.get(id); waiting.delete(id); if (f) f([status, body]); };
  const ask = (model, json, photo) => new Promise(r => { const id = ++calls; waiting.set(id, r); N.gemini(id, model, json, photo || ""); });

  async function estimate(photo, note, onSlow) {
    const known = state.known.filter(k => k.name.trim());
    const json = C.buildRequest(!!photo, note, known);
    return C.race(async m => C.parseResponse(...await ask(m, json, photo), known), C.MODELS, { onSlow });
  }

  async function analyze() {
    const mine = ++token, d = draft;
    d.busy = true; d.error = null; renderSheet();
    const r = await estimate(d.photo, d.note, () => {
      const p = $("wait");
      if (p && mine === token) p.textContent = "Google braucht gerade länger. Ich frage parallel ein zweites Modell.";
    });
    if (mine !== token || draft !== d) return;
    d.busy = false;
    if (r.ok) {
      Object.assign(d, { items: r.items, min: r.min, max: r.max, tip: r.tip, share: 1, estimated: true });
      d.shown = r.pieces;
      if (!d.counted) d.count = r.pieces;
      if (!d.named) d.name = r.name;
    } else {
      d.error = r.error;
      if (!d.items.length) d.items.push({ name: "", grams: 0, kcal: 0, protein: 0, manual: true });
    }
    keepDraft(); renderSheet();
  }

  const ERR = {
    no_key: ["Kein Gemini-Schlüssel hinterlegt", "Richte ihn in den Einstellungen ein oder gib die Kalorien selbst ein."],
    bad_key: ["Google lehnt den Schlüssel ab", "Prüfe ihn in den Einstellungen."],
    quota: ["Kontingent aufgebraucht", "Google nimmt gerade keine weiteren Anfragen an. Versuch es später noch einmal oder gib die Kalorien selbst ein."],
    timeout: ["Google antwortet gerade nicht", "Die Server sind überlastet, dein Internet ist in Ordnung. Versuch es gleich noch einmal oder gib die Werte selbst ein."],
    network: ["Keine Verbindung", "Prüfe dein Internet und versuch es noch einmal."],
    no_food: ["Kein Essen erkannt", "Beschreib unten, was es ist, oder mach ein neues Foto."],
    server: ["Die Schätzung hat nicht geklappt", "Versuch es noch einmal oder gib die Kalorien selbst ein."]
  };

  function renderSheet() {
    const d = draft, sheet = $("sheet");
    if (!d) return;
    const oldScroll = sheet.hidden ? 0 : (sheet.querySelector(".scroll") || {}).scrollTop || 0;
    const kcal = h("div", { class: "num" }), after = h("div", { class: "soft small" }), saveBtn = h("button", { class: "main", onclick: commit });
    const range = h("div", { class: "soft small" });
    const update = () => {
      const t = C.totals(d), then = { goal: state.goal, budget: state.budget, extra: state.extra, meals: state.meals.filter(m => m.id !== d.editing).concat(d) }, sum = C.day(then, d.day), left = pts() ? sum.pointsLeft : sum.left;
      kcal.replaceChildren(nf(val(t)), h("small", {}, " " + unit(val(t))));
      const span = d.min && d.max > d.min ? `${nf(d.min * C.factor(d))} bis ${nf(d.max * C.factor(d))}` : "";
      range.textContent = pts() ? (span ? `ca. ${span} kcal` : `${nf(t.kcal)} kcal`) : span ? `Spanne ca. ${span}` : `${nf(t.protein)} g Eiweiß`;
      hint.hidden = !pts() || !d.items.some(C.rough);
      for (const f of rowPoints) f();
      const one = d.items.reduce((a, i) => a + (pts() ? C.itemPoints(i) : i.kcal), 0) / d.shown;
      each.textContent = !(one > 0) ? "" : d.shown > 1 ? `Erkannt: ${d.shown} Stück, je ca. ${amount(one)}` : `Je ca. ${amount(one)}`;
      minus.disabled = d.count <= .5;
      after.textContent = "Danach " + leftText(left, then, d.day, "noch");
      saveBtn.textContent = d.editing ? "Änderungen speichern" : `${amount(val(t))} eintragen`;
      saveBtn.disabled = d.busy || !(t.kcal > 0);
      saveBtn.hidden = !!d.busy;
    };
    const hint = h("p", { class: "soft small", style: "margin:4px 0 8px" }, "Ohne Angaben zu Zucker und Fett sind die Punkte grob aus den Kalorien überschlagen. „Schätzen lassen“ macht sie genauer.");
    const rowPoints = [];
    // Anzahl: antippen, eintippen oder mit Minus und Plus
    const each = h("div", { class: "soft small" });
    const count = h("input", { inputmode: "decimal", value: cnt(d.count), "aria-label": "Anzahl", maxlength: 5 });
    const setCount = (v, fromTyping) => {
      if (!v) return;
      d.count = v; d.counted = true;
      if (!fromTyping) { count.value = cnt(v); keepDraft(); }
      update();
    };
    count.onfocus = () => count.select();
    count.oninput = () => setCount(C.parseCount(count.value), true);
    count.onchange = () => { count.value = cnt(d.count); keepDraft(); };
    const minus = h("button", { "aria-label": "Eins weniger", onclick: () => setCount(C.stepCount(d.count, -1)) }, "−");
    const plus = h("button", { "aria-label": "Eins mehr", onclick: () => setCount(C.stepCount(d.count, 1)) }, "+");
    const countBlock = h("div", { class: "count" }, h("div", {}, h("b", {}, "Anzahl"), each), h("div", { class: "step", role: "group", "aria-label": "Anzahl" }, minus, count, plus));
    const name = h("input", { class: "name", value: d.name, placeholder: "Was hast du gegessen?", "aria-label": "Name der Mahlzeit", maxlength: 60, oninput: e => { d.name = e.target.value; d.named = !!d.name.trim(); }, onchange: keepDraft });
    const row = (it, idx) => {
      const g = h("input", { inputmode: "numeric", value: it.grams || "", placeholder: "–", "aria-label": "Gramm " + it.name });
      const k = h("input", { inputmode: "numeric", value: it.kcal || "", placeholder: "0", "aria-label": "Kalorien " + it.name });
      g.oninput = () => { C.setGrams(it, g.value); k.value = it.kcal || ""; d.min = d.max = 0; update(); };
      k.oninput = () => { C.setKcal(it, k.value); d.min = d.max = 0; update(); };
      g.onchange = k.onchange = keepDraft;
      for (const f of [g, k]) f.onfocus = () => f.select();
      const label = it.manual || !it.name
        ? h("input", { value: it.name, placeholder: "Zutat", "aria-label": "Zutat", maxlength: 60, style: "text-align:left;padding-right:8px", oninput: e => { it.manual = true; it.name = e.target.value; }, onchange: keepDraft })
        : h("span", {}, it.name);
      // Punkte je Zutat. Bei eigenen Werten wechselt Antippen zwischen eigenem und berechnetem Wert.
      const p = h(it.own ? "button" : "span", { class: "pts" + (it.own ? " own" : ""), onclick: it.own && (() => { it.calc = !it.calc; keepDraft(); update(); }) });
      if (pts()) rowPoints.push(() => {
        const n = Math.round(C.itemPoints(it));
        p.textContent = (C.rough(it) ? "≈ " : "") + n + (n === 1 ? " Punkt" : " Punkte") + (it.own ? (it.calc ? ", berechnet" : ", dein Wert") : it.free ? ", frei" : "");
      });
      return h("div", { class: "item" }, pts() ? h("div", { class: "lab" }, label, p) : label, h("div", { class: "field" }, g, h("span", {}, "g")), h("div", { class: "field k" }, k, h("span", {}, "kcal")),
        iconBtn("x", (it.name || "Zutat") + " entfernen", () => { d.items.splice(idx, 1); d.min = d.max = 0; keepDraft(); renderSheet(); }));
    };
    const note = h("textarea", { rows: 2, maxlength: 500, placeholder: d.photo ? "z. B. in 1 EL Öl gebraten, 200 g Hähnchen" : "z. B. 2 Brötchen mit Butter und Käse, ein Milchkaffee", oninput: e => { d.note = e.target.value; again.disabled = !canAsk(); }, onchange: keepDraft });
    note.value = d.note || "";
    const canAsk = () => !d.busy && (!!d.photo || !!(d.note || "").trim());
    const again = h("button", { class: "ghost", style: "width:100%;margin-top:10px", disabled: !canAsk(), onclick: () => { document.activeElement.blur(); analyze(); } }, d.photo && (d.estimated || d.error) ? "Neu schätzen" : "Kalorien schätzen lassen");
    const noteBlock = h("div", { class: "block" }, h("label", {}, d.photo ? "Genauer machen" : "Beschreiben und schätzen lassen"),
      d.tip && h("p", { class: "soft small", style: "margin-bottom:8px" }, d.tip), note, again);

    const err = d.error && ERR[d.error];
    const parts = d.busy
      ? [h("div", { class: "block", role: "status" }, h("h2", {}, "Schätze Kalorien …"), h("p", { class: "soft", id: "wait" }, "Das dauert meist ein paar Sekunden."))]
      : [
        err && h("div", { class: "err", role: "alert" }, h("b", {}, err[0]), err[1],
          h("div", {}, d.error === "no_key" || d.error === "bad_key"
            ? h("button", { class: "link", style: "color:inherit;text-decoration:underline", onclick: () => { const d = draft; closeDraft(true); parked = d; goKey(); } }, "Zu den Einstellungen")
            : d.error !== "no_food" && h("button", { class: "link", style: "color:inherit;text-decoration:underline", onclick: analyze }, "Noch einmal versuchen"))),
        !d.photo && !d.editing && !d.estimated && noteBlock,
        h("div", { class: "block" }, !d.photo && !d.editing && !d.estimated && h("label", {}, "Oder selbst eintragen"), name),
        h("div", { class: "sum" }, h("div", {}, kcal, range), after),
        countBlock,
        d.shown > 1 && d.items.length > 0 && h("p", { class: "soft small", style: "margin:14px 0 6px" }, `Zutaten für alle ${d.shown} Stück zusammen`),
        d.items.length > 0 && h("div", { class: "card", style: "padding:8px 8px 8px 16px" }, d.items.map(row)),
        hint,
        h("button", { class: "link", onclick: () => { d.items.push({ name: "", grams: 0, kcal: 0, protein: 0, manual: true }); d.min = d.max = 0; renderSheet(); } }, "+ Zutat hinzufügen"),
        h("div", { class: "block" }, h("label", {}, "Davon gegessen"), h("div", { class: "chips" },
          [[.25, "¼"], [.5, "½"], [.75, "¾"], [1, "Alles"]].map(([v, l]) => h("button", { "aria-pressed": String(d.share === v), onclick: e => { d.share = v; for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); keepDraft(); update(); } }, l)))),
        (d.photo || d.editing || d.estimated) && noteBlock,
        d.editing && h("button", { class: "ghost", style: "width:100%;margin-top:20px;background:var(--warn-soft);color:var(--warn)", onclick: remove }, icon("trash"), "Mahlzeit löschen")
      ];
    const img = d.photo && h("img", { class: "photo", src: photoUrl(d.photo), alt: "Dein Essensfoto" });
    if (img) img.onerror = () => img.parentNode.remove();
    const title = d.editing ? "Mahlzeit bearbeiten" : "Neue Mahlzeit";
    sheet.replaceChildren(
      h("header", {}, h("div", {}, h("h1", {}, title), h("div", { class: "soft small" }, dayName(d.day, true) + (d.day === today() ? "" : ", " + dayDate(d.day)))), iconBtn("x", "Schließen", () => closeDraft())),
      h("div", { class: "scroll" }, h("div", { class: "wrap" + (d.photo ? " cols" : "") },
        img && h("div", { class: "scan" + (d.busy ? " on" : "") }, img), h("div", {}, parts))),
      h("footer", { hidden: d.busy }, saveBtn));
    sheet.hidden = false; $("app").inert = true;
    update();
    sheet.querySelector(".scroll").scrollTop = oldScroll;
  }

  function commit() {
    const d = draft, old = state.meals.find(m => m.id === d.editing);
    const [y, mo, da] = d.day.split("-").map(Number), now = new Date();
    const items = d.items.filter(i => i.kcal > 0 || i.name.trim()).map(i => ({ name: i.name.trim() || "Zutat", grams: i.grams, kcal: i.kcal, protein: i.protein || 0, sugar: i.sugar, sat: i.sat, free: i.free, fixed: i.fixed, own: i.own, calc: i.calc }));
    const meal = {
      id: old ? old.id : newId(), day: d.day,
      ts: old ? old.ts : new Date(y, mo - 1, da, now.getHours(), now.getMinutes(), now.getSeconds()).getTime(),
      name: d.name.trim() || (items[0] && items[0].name !== "Zutat" ? items[0].name : "Mahlzeit"),
      items, share: d.share, count: d.count, shown: d.shown, photo: d.photo || "", note: d.note || "", min: d.min || 0, max: d.max || 0, tip: d.tip || "", estimated: !!d.estimated
    };
    state.meals = state.meals.filter(m => m.id !== meal.id).concat(meal);
    if (!old && meal.photo) N.shrinkPhoto(meal.photo);
    shown = d.day; view = "today";
    closeDraft(true);
    const now2 = C.day(state, d.day), left = pts() ? now2.pointsLeft : now2.left;
    toast(`Eingetragen. ${leftText(left, state, d.day, "Noch")}.`);
  }
  function remove() {
    const m = state.meals.find(x => x.id === draft.editing);
    state.meals = state.meals.filter(x => x !== m);
    closeDraft(true);
    toast("Mahlzeit gelöscht.", "Rückgängig", () => { state.meals.push(m); save(); render(); });
  }

  // ---------- Verlauf ----------
  let weekEnd = null;
  function historyView() {
    const end = weekEnd || today(), w = C.week(state, end), of = d => pts() ? d.points : d.eaten, aim = goalNow(), max = Math.max(aim * 1.15, ...w.days.map(of));
    const range = `${C.parseDay(w.days[0].key).toLocaleDateString("de-DE", { day: "numeric", month: "short" })} bis ${C.parseDay(end).toLocaleDateString("de-DE", { day: "numeric", month: "short" })}`;
    const weekBars = (days, of, aim, max, look, words) => {
    const bars = h("div", { class: "bars" }, days.map(d => h("button", {
      "aria-label": `${dayName(d.key, true)}: ${words(d)}`,
      onclick: () => { shown = d.key; go("today"); }
    }, h("span", { class: "track" }, d.logged && h("span", { class: "val" }, nf(of(d))),
      h("span", { class: "bar" + (d.logged ? look(d) : " no"), style: `height:${of(d) / max * 87}%` })),
      C.parseDay(d.key).toLocaleDateString("de-DE", { weekday: "short" }))));
    // Beschriftung unten ist 27 px hoch, der Rest der 190 px gehört den Balken.
    bars.append(h("div", { class: "goal", style: `bottom:${27 + 163 * .87 * aim / max}px` }));
    return bars;
    };
    const bars = weekBars(w.days, of, aim, max, d => of(d) > aim ? " hi" : "", d => d.logged ? amount(of(d)) : "nichts eingetragen");
    const ws7 = C.weekSteps(state, end), showSteps = stepsState() === "ok" && !state.stepsOff;
    const stepsCard = showSteps && h("section", { class: "card" }, h("h2", {}, ws7.logged ? `Im Schnitt ${nf(ws7.avg)} Schritte` : "Schritte"),
      h("p", { class: "soft small" }, ws7.logged ? `Grün heißt: ${nf(state.stepGoal)} Schritte geschafft.` : "Für diese Woche liegen keine Schritte vor."),
      weekBars(ws7.days, d => d.steps, state.stepGoal, Math.max(state.stepGoal * 1.15, ...ws7.days.map(d => d.steps)), d => d.steps >= state.stepGoal ? "" : " walk", d => d.logged ? nf(d.steps) + " Schritte" : "keine Daten"));
    const kg = h("input", { inputmode: "decimal", id: "kg", placeholder: "z. B. 93,0" });
    const ws = state.weights, last = ws[ws.length - 1], first = ws[0];
    const setKg = () => {
      if (!C.setWeight(state, today(), kg.value)) return toast("Bitte ein Gewicht in kg eingeben.");
      save(); render(); toast("Gewicht gespeichert.");
    };
    return {
      header: h("header", {}, h("div", {}, h("h1", {}, "Verlauf"), h("div", { class: "soft small" }, range)),
        iconBtn("left", "Woche davor", () => { weekEnd = C.addDays(end, -7); render(); }),
        iconBtn("right", "Woche danach", () => { const n = C.addDays(end, 7); weekEnd = n >= today() ? null : n; render(); }, end === today())),
      content: h("div", { class: "cols", style: "padding-top:10px" },
        h("section", { class: "card" }, h("h2", {}, w.logged ? `Im Schnitt ${amount(pts() ? w.avgPoints : w.avg)}` : "Noch keine Einträge"),
          h("p", { class: "soft small" }, w.logged ? `Aus ${w.logged} ${w.logged === 1 ? "Tag" : "Tagen"} mit Einträgen. Die gestrichelte Linie ist dein Ziel.${pts() ? ` Das waren im Schnitt ${nf(w.avg)} kcal.` : ""}` : "Sobald du Mahlzeiten einträgst, siehst du hier deine Woche."), bars),
        h("section", { class: "card" }, h("h2", {}, last ? `${kgf(last.kg)} kg` : "Gewicht"),
          h("p", { class: "soft small" }, ws.length > 1 ? `${kgf(Math.abs(last.kg - first.kg))} kg ${last.kg <= first.kg ? "weniger" : "mehr"} als am ${dayDate(first.day)}. Schwankungen von ein bis zwei Kilo sind normal.` : "Am besten morgens wiegen, immer unter gleichen Bedingungen."),
          ws.length > 1 && weightChart(ws),
          h("div", { class: "row", style: "margin-top:16px" }, h("div", {}, h("label", { for: "kg" }, "Heutiges Gewicht in kg"), kg), h("button", { class: "main", onclick: setKg }, "Speichern")),
          last && h("button", { class: "link small", onclick: () => { const x = ws.pop(); save(); render(); toast("Letzter Eintrag gelöscht.", "Rückgängig", () => { state.weights.push(x); save(); render(); }); } }, `Eintrag vom ${dayDate(last.day)} löschen`)),
        stepsCard)
    };
  }
  function weightChart(all) {
    const ws = all.slice(-60), t = ws.map(w => C.parseDay(w.day).getTime()), v = ws.map(w => w.kg);
    const lo = Math.min(...v) - .5, hi = Math.max(...v) + .5, W = 320, H = 110;
    const p = ws.map((w, i) => [6 + (t[i] - t[0]) / (t[t.length - 1] - t[0] || 1) * (W - 12), H - 8 - (w.kg - lo) / (hi - lo) * (H - 16)]);
    return s("svg", { class: "wchart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Gewichtsverlauf" },
      s("polyline", { points: p.map(a => a.join()).join(" "), fill: "none", stroke: "var(--go)", "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }),
      ...p.map((a, i) => s("circle", { cx: a[0], cy: a[1], r: i === p.length - 1 ? 5 : 2.5, fill: "var(--go)" })));
  }

  // ---------- Einstellungen ----------
  function settingsView() {
    const goal = h("input", { inputmode: "numeric", id: "goal", value: state.goal });
    const setGoal = () => {
      const v = C.clampGoal(goal.value, state.profile), typed = Math.round(C.num(goal.value, 99999));
      state.goal = v; save(); render();
      toast(v !== typed ? `Möglich sind ${nf(C.minGoal(state.profile))} bis ${nf(C.GOAL.max)} kcal. Ziel ist jetzt ${nf(v)}.` : `Tagesziel: ${nf(v)} kcal`);
    };
    const unitBtn = (u, label) => h("button", { "aria-pressed": String(state.unit === u), onclick: () => { state.unit = u; save(); render(); } }, label);
    const bud = h("input", { inputmode: "numeric", id: "budget", value: C.budget(state) });
    const extra = h("input", { inputmode: "numeric", id: "extra", value: state.extra || 0 });
    const setBudget = () => {
      const ex = C.parseExtra(extra.value), v = C.parseBudget(bud.value, state.profile, ex), typed = Math.round(C.num(bud.value, 999));
      state.extra = ex;
      state.budget = v === C.pointsFor(state.goal) ? null : v; save(); render();
      toast(v && v > typed ? `${typed} Punkte wären zu wenig. Budget ist jetzt ${v}. ${state.profile ? "Mit mehr Wochenextra geht es niedriger." : "Fülle zuerst dein Profil aus."}`
        : v && v < typed ? `Mehr als ${v} Punkte gehen nicht.` : `Budget: ${C.budget(state)} Punkte am Tag${ex ? `, ${ex} Wochenextra` : ""}`);
    };
    // Profil: daraus schlägt die App ein passendes Ziel vor
    const pr = state.profile || {}, lastKg = state.weights.length ? state.weights[state.weights.length - 1].kg : pr.kg;
    const pick = (label, id, value, mode) => { const f = h("input", { id, inputmode: mode, value: value == null ? "" : String(value).replace(".", ",") }); return [h("div", {}, h("label", { for: id }, label), f), f]; };
    let sex = pr.sex || "";
    const sexBtns = h("div", { class: "chips pair", role: "group", "aria-label": "Geschlecht" }, [["f", "Frau"], ["m", "Mann"]].map(([v, l]) =>
      h("button", { "aria-pressed": String(sex === v), onclick: e => { sex = v; for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); } }, l)));
    const [ageBox, age] = pick("Alter", "age", pr.age, "numeric"), [cmBox, cm] = pick("Größe (cm)", "cm", pr.cm, "decimal"), [kgBox, pkg] = pick("Gewicht (kg)", "pkg", lastKg, "decimal");
    const setProfile = () => {
      const p = C.parseProfile(sex, age.value, cm.value, pkg.value);
      if (!p) return toast(C.num(age.value, 120) > 0 && C.num(age.value, 120) < 18 ? "Der Zielvorschlag gilt nur für Erwachsene." : "Bitte alle vier Angaben ausfüllen.");
      const x = C.suggest(p), old = { goal: state.goal, budget: state.budget, extra: state.extra, profile: state.profile };
      state.profile = p; state.goal = x.kcal; state.budget = null; state.extra = 0; save(); render();
      toast(`Neues Ziel: ${nf(x.kcal)} kcal, ${C.budget(state)} Punkte.`, "Rückgängig", () => { Object.assign(state, old); save(); render(); });
    };
    const info = state.profile && C.suggest(state.profile);
    const profileCard = h("section", { class: "card" }, h("h2", {}, "Dein Profil"), sexBtns,
      h("div", { class: "three" }, ageBox, cmBox, kgBox),
      h("button", { class: "ghost", style: "width:100%;margin-top:12px", onclick: setProfile }, "Passendes Ziel berechnen"),
      h("p", { class: "soft small", style: "margin-top:10px" }, !info ? "Daraus berechnet die App ein Ziel, das zu dir passt. Die Angaben bleiben auf diesem Gerät."
        : `Dein Bedarf liegt bei etwa ${nf(info.need)} kcal am Tag, wenn du überwiegend sitzt. ` + (info.hold ? "Du bist schon im unteren Normalbereich. Der Vorschlag hält dein Gewicht, statt weiter abzunehmen." : `Der Vorschlag von ${nf(info.kcal)} kcal liegt moderat darunter.`)),
      h("p", { class: "soft small", style: "margin-top:6px" }, "Nicht geeignet in Schwangerschaft und Stillzeit. Bei Vorerkrankungen sprich das Ziel vorher ärztlich ab."));
    const knownRow = (k, i) => {
      const n = h("input", { value: k.name, "aria-label": "Lebensmittel", placeholder: "Lebensmittel", maxlength: 60, onchange: () => { k.name = n.value.trim(); save(); } });
      const p = h("input", { value: cnt(k.points), inputmode: "decimal", "aria-label": "Punkte für " + (k.name || "neues Lebensmittel"), style: "text-align:center", onchange: () => { k.points = C.parsePoints(p.value); p.value = cnt(k.points); save(); } });
      p.onfocus = () => p.select();
      return h("div", { class: "known" }, n, p, iconBtn("x", (k.name || "Eintrag") + " entfernen", () => {
        state.known.splice(i, 1); save(); render();
        toast("Wert entfernt.", "Rückgängig", () => { state.known.splice(i, 0, k); save(); render(); });
      }));
    };
    const st = stepsState(), sg = h("input", { inputmode: "numeric", id: "stepgoal", value: state.stepGoal });
    const setSteps = () => { state.stepGoal = C.parseStepGoal(sg.value); save(); render(); toast(`Schrittziel: ${nf(state.stepGoal)} am Tag`); };
    const connected = st === "ok" && !state.stepsOff;
    const stepsSettings = st !== "none" && h("section", { class: "card", id: "stepcard" }, h("h2", {}, "Schritte"),
      h("p", { class: "soft small", style: "margin:4px 0 12px" }, "Slimfast liest nur die Anzahl deiner Schritte aus Health Connect und zeigt sie an. Sie bleiben auf diesem Gerät und ändern dein Kalorien- oder Punkteziel nicht."),
      connected ? [h("div", { class: "row" }, h("div", {}, h("label", { for: "stepgoal" }, "Schritte pro Tag"), sg), h("button", { class: "main", onclick: setSteps }, "Speichern")),
        h("p", { class: "soft small", style: "margin-top:12px" }, "Mit einer Uhr: In Samsung Health muss das Teilen mit Health Connect eingeschaltet sein."),
        h("div", { class: "two" }, h("button", { class: "ghost", onclick: () => N.openHealth() }, "Health Connect"), h("button", { class: "ghost", onclick: () => { state.stepsOff = true; save(); render(); toast("Schritte ausgeblendet."); } }, "Ausblenden"))]
        : h("button", { class: "ghost", style: "width:100%", onclick: () => { if (st === "ok") window.onStepsPermission(true); else N.askSteps(); } }, icon("step"), "Schritte anzeigen"));
    const has = N.hasKey();
    const key = h("input", { id: "key", type: "password", autocomplete: "off", placeholder: has ? "Neuen Schlüssel einfügen" : "Schlüssel hier einfügen" });
    const btn = h("button", { class: "main", onclick: testKey }, has ? "Prüfen" : "Speichern");
    async function testKey() {
      const k = key.value.trim();
      if (!k && !has) return toast("Füge zuerst den Schlüssel ein.");
      if (k && !N.setKey(k)) return toast("Der Schlüssel ließ sich nicht sicher speichern.");
      btn.disabled = true; btn.textContent = "Prüfe …";
      const r = await estimate("", "Ein Apfel");
      if (r.ok && parked && !draft) {
        // Mit der Mahlzeit weitermachen, die am fehlenden Schlüssel hängen geblieben ist.
        const d = parked;
        parked = null; view = "today";
        render(); openDraft(d); analyze();
        return toast("Schlüssel funktioniert.");
      }
      if (view === "settings") render();
      toast(r.ok ? "Schlüssel funktioniert. Du kannst loslegen." : r.error === "bad_key" ? "Google lehnt diesen Schlüssel ab." : r.error === "network" ? "Gespeichert, aber gerade keine Verbindung zum Prüfen." : ERR[r.error][0] + ".");
    }
    return {
      header: h("header", {}, iconBtn("left", "Zurück", () => go("today")), h("div", {}, h("h1", {}, "Einstellungen"))),
      content: h("div", { class: "cols", style: "padding-top:10px" },
        h("div", {}, profileCard, h("section", { class: "card" }, h("h2", {}, "Tagesziel"),
          h("div", { class: "chips pair", role: "group", "aria-label": "Anzeigen in" }, unitBtn("points", "SmartPoints"), unitBtn("kcal", "Kalorien")),
          pts() && h("div", { class: "row", style: "margin-top:16px" }, h("div", {}, h("label", { for: "budget" }, "Punkte pro Tag"), bud), h("div", {}, h("label", { for: "extra" }, "Wochenextra"), extra), h("button", { class: "main", onclick: setBudget }, "Speichern")),
          pts() && h("p", { class: "soft small", style: "margin-top:8px" }, state.budget ? `Eigenes Budget. Zu deinem Kalorienziel passen etwa ${C.pointsFor(state.goal)} Punkte.` : "Aus deinem Kalorienziel abgeleitet, kein offizielles Weight-Watchers-Budget."),
          pts() && h("p", { class: "soft small", style: "margin-top:6px" }, "Das Wochenextra gilt von Montag bis Sonntag. Alles über dem Tagesbudget wird davon abgezogen."),
          h("div", { class: "row", style: "margin-top:12px" }, h("div", {}, h("label", { for: "goal" }, "Kalorien pro Tag"), goal), h("button", { class: "main", onclick: setGoal }, "Speichern")),
          h("p", { class: "soft small", style: "margin-top:12px" }, "Die Schätzungen aus Fotos sind grob. Verstecktes Fett und Portionsgrößen sind auf Bildern schwer zu erkennen.")),
        pts() && h("section", { class: "card" }, h("h2", {}, "Deine Punktewerte"),
          h("p", { class: "soft small", style: "margin:4px 0 10px" }, "Diese Werte gehen vor. Alles andere rechnet die App aus Kalorien, Zucker, gesättigtem Fett und Eiweiß. Gemüse und Obst haben 0 Punkte."),
          state.known.map(knownRow),
          h("button", { class: "link", onclick: () => { state.known.push({ name: "", points: 0 }); save(); render(); const f = document.querySelectorAll(".known"); f[f.length - 1].querySelector("input").focus(); } }, "+ Lebensmittel hinzufügen"))),
        h("div", {}, stepsSettings, h("section", { class: "card", id: "keycard" }, h("h2", {}, "Fotoerkennung mit Gemini"),
          h("p", { class: "soft small", style: "margin:4px 0 10px" }, has ? N.web ? "Ein Schlüssel ist in dieser App auf deinem Gerät gespeichert." : "Ein Schlüssel ist auf diesem Gerät verschlüsselt gespeichert." : "Einmal einrichten, dann schätzt Google Gemini deine Fotos."),
          !has && h("ol", {}, h("li", {}, "aistudio.google.com/apikey öffnen und mit Google anmelden."), h("li", {}, "Auf „Create API key“ tippen und den Schlüssel kopieren."), h("li", {}, "Hier einfügen und speichern.")),
          h("button", { class: "ghost", style: "width:100%;margin:10px 0 14px", onclick: () => N.openKeyPage() }, "Schlüssel bei Google holen"),
          h("div", { class: "row" }, h("div", {}, h("label", { for: "key" }, "API-Schlüssel"), key), btn),
          has && h("button", { class: "link small", onclick: () => { N.clearKey(); render(); toast("Schlüssel entfernt."); } }, "Schlüssel entfernen"),
          h("p", { class: "soft small", style: "margin-top:12px" }, "Zum Schätzen gehen Foto und Beschreibung an Google. Im kostenlosen Tarif darf Google sie zur Verbesserung seiner Produkte nutzen. Tagebuch und Gewicht bleiben auf diesem Gerät."))))
    };
  }

  // ---------- Start ----------
  window.onBack = () => {
    if (draft) { closeDraft(); return true; }
    if (view !== "today" || shown !== today()) { view = "today"; shown = today(); render(); return true; }
    return false;
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { if (draft) keepDraft(); return; }
    refreshSteps();
    // Über Mitternacht offen geblieben: auf den neuen Tag springen.
    if (lastToday !== today()) { if (shown === lastToday) shown = today(); lastToday = today(); if (!draft) render(); }
  });
  N.keepPhotos(JSON.stringify(state.meals.map(m => m.photo).concat(state.draft ? state.draft.photo : "").filter(Boolean)));
  render();
  refreshSteps();
  if (location.hash === "#schritte") { go("settings"); const c = $("stepcard"); if (c) c.scrollIntoView(); }
  if (state.draft) { const d = state.draft; d.busy = false; if (d.photo && !d.items.length && !d.error) d.error = "server"; openDraft(d); }
  window.onPhoto();
})();
