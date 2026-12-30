/* Reine Rechen- und Auswertungslogik, ohne Oberfläche. Getestet in test/core.test.js. */
(function (root) {
  "use strict";
  const GOAL = { def: 2200, min: 1500, max: 4000 };
  // Reihenfolge der Modelle: Ist eins überlastet, verbraucht oder abgeschaltet, kommt das nächste dran.
  // Flash-Lite zuerst: antwortet meist in Sekunden. Gemini 3.8 Flash ist im Gratis-Tarif oft überlastet und bleibt darum draußen.
  const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash"];
  const pad = n => String(n).padStart(2, "0");

  function dayKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseDay(k) { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 12); }
  function addDays(k, n) { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); }

  function num(v, max) {
    // "2.200" ist auf Deutsch zweitausendzweihundert, "93,4" und "93.4" sind Kommazahlen.
    const n = typeof v === "number" ? v
      : parseFloat(String(v == null ? "" : v).trim().replace(/\.(?=\d{3}(?!\d))/g, "").replace(",", "."));
    return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0;
  }
  /** Grundumsatz nach Mifflin-St. Jeor. */
  function restKcal(p) { return 10 * p.kg + 6.25 * p.cm - 5 * p.age + (p.sex === "f" ? -161 : 5); }
  /** Untergrenze fürs Ziel: der eigene Grundumsatz, nie unter 1.200. Ohne Profil 1.500. */
  function minGoal(p) { return p ? Math.max(1200, Math.floor(restKcal(p) / 50) * 50) : GOAL.min; }
  /** Profil aus Eingaben oder null, wenn etwas fehlt oder nicht stimmen kann. */
  function parseProfile(sex, age, cm, kg) {
    const p = { sex, age: Math.round(num(age, 120)), cm: Math.round(num(cm, 250)), kg: Math.round(num(kg, 400) * 10) / 10 };
    if (p.cm > 0 && p.cm < 3) p.cm = Math.round(num(cm, 3) * 100);
    return (sex === "f" || sex === "m") && p.age >= 18 && p.cm >= 130 && p.kg >= 35 ? p : null;
  }
  /**
   * Zielvorschlag: Bedarf bei überwiegend sitzendem Alltag minus 20 %, höchstens minus 500 kcal.
   * Unter einem BMI von 20 schlägt die App kein Defizit mehr vor.
   */
  function suggest(p) {
    const need = restKcal(p) * 1.4, bmi = p.kg / (p.cm / 100) ** 2, hold = bmi < 20;
    const kcal = Math.max(minGoal(p), Math.round((hold ? need : need - Math.min(500, need * .2)) / 50) * 50);
    return { need: Math.round(need / 10) * 10, bmi: Math.round(bmi * 10) / 10, hold, kcal: Math.min(kcal, GOAL.max) };
  }
  function clampGoal(v, profile) {
    const n = Math.round(num(v, 99999));
    return n ? Math.min(Math.max(n, minGoal(profile)), GOAL.max) : profile ? suggest(profile).kcal : GOAL.def;
  }

  /**
   * Die Bestandteile gelten für die gezeigte Menge (shown Stück, meist 1). Gegessen wurden count Stück,
   * davon der Anteil share. Ältere Einträge ohne Anzahl zählen wie bisher einfach.
   */
  function factor(meal) { return (meal.count || 1) / (meal.shown || 1) * (meal.share || 1); }
  /** Anzahl aus einer Eingabe: 0,25 bis 99, auf Viertel gerundet. Ungültiges ergibt 0. */
  function parseCount(v) {
    const n = Math.round(num(v, 99) * 4) / 4;
    return n > 0 ? n : 0;
  }
  /** Plus und Minus springen auf die nächste ganze Zahl; unter 1 bleibt nur noch die Hälfte. */
  function stepCount(count, dir) {
    if (dir > 0) return Math.min(Math.floor(count) + 1, 99);
    return count > 1 ? Math.ceil(count) - 1 : Math.min(count, .5);
  }
  // ---------- SmartPoints ----------
  // Inoffizielle, nachgerechnete Formel des Systems von 2015 bis 2021.
  // Fehlen Zucker und gesättigtes Fett (alte oder selbst getippte Einträge), zählt eine übliche Mischkost: 0,032 je kcal.
  const PER_KCAL = .032, FREE_KCAL = 200;
  function itemPoints(i) {
    if (i.free && i.fixed == null) return 0;
    if (i.fixed != null && !i.calc) return i.fixed;
    if (i.sugar == null || i.sat == null) return i.kcal * PER_KCAL;
    return Math.max(0, i.kcal * .0305 + i.sat * .275 + i.sugar * .12 - (i.protein || 0) * .098);
  }
  /** Ob die Punkte eines Bestandteils nur aus den Kalorien überschlagen sind. */
  function rough(i) { return i.kcal > 0 && !i.free && (i.fixed == null || !!i.calc) && (i.sugar == null || i.sat == null); }
  /** Punkte, die zu einem Kalorienziel passen. Für Obst und Gemüse mit 0 Punkten bleiben 200 kcal frei. */
  function pointsFor(kcal) { return Math.round((kcal - FREE_KCAL) * PER_KCAL); }
  function budget(state) { return state.budget || pointsFor(state.goal); }
  /** Kleinstes Tagesbudget. Ein Wochenextra zählt anteilig mit, damit der Schnitt nicht unter die Untergrenze fällt. */
  function minBudget(profile, extra) { return Math.ceil(pointsFor(minGoal(profile)) - (extra || 0) / 7); }
  function parseExtra(v) { return Math.round(num(v, 70)); }
  /** Rest vom Wochenextra (Montag bis Sonntag): Alles über dem Tagesbudget wird davon abgezogen. */
  function extraLeft(state, key) {
    const monday = addDays(key, -((parseDay(key).getDay() + 6) % 7));
    let used = 0;
    for (let i = 0; i < 7; i++) used += Math.max(0, -day(state, addDays(monday, i)).pointsLeft);
    return (state.extra || 0) - used;
  }
  /** Eigenes Budget; leer heißt: aus dem Kalorienziel ableiten. */
  function parseBudget(v, profile, extra) {
    const n = Math.round(num(v, 999));
    return n ? Math.min(Math.max(n, minBudget(profile, extra)), pointsFor(GOAL.max)) : null;
  }
  // Startwerte aus der Erinnerung des Nutzers, mit Formel und Listen abgeglichen. In der App änderbar.
  const KNOWN = [
    { name: "Brötchen", points: 5 },
    { name: "Butter, 1 TL (5 g)", points: 2 },
    { name: "Glas Wein (0,25 l)", points: 6 },
    { name: "Döner", points: 27 },
    { name: "McDonald's-Menü ohne Zuckergetränk", points: 27 },
    { name: "Müller Joghurt mit der Ecke (150 g)", points: 9 },
    { name: "Tomatenmark", points: 0 }
  ];
  function parsePoints(v) { return Math.round(num(v, 200) * 2) / 2; }

  function totals(meal) {
    const f = factor(meal);
    let kcal = 0, protein = 0, points = 0;
    for (const i of meal.items) { kcal += i.kcal; protein += i.protein || 0; points += itemPoints(i); }
    return { kcal: Math.round(kcal * f), protein: Math.round(protein * f), points: Math.round(points * f) };
  }
  function day(state, key) {
    const meals = state.meals.filter(m => m.day === key).sort((a, b) => a.ts - b.ts);
    let eaten = 0, protein = 0, points = 0;
    for (const m of meals) { const t = totals(m); eaten += t.kcal; protein += t.protein; points += t.points; }
    return { meals, eaten, protein, points, left: state.goal - eaten, pointsLeft: budget(state) - points };
  }
  /** Neue Grammzahl: alle Nährwerte und feste Punkte wachsen im gleichen Verhältnis mit. */
  function setGrams(item, grams) {
    const g = Math.round(num(grams, 5000));
    if (item.grams > 0 && g > 0) {
      const base = item.base || (item.base = { grams: item.grams, kcal: item.kcal, protein: item.protein || 0, sugar: item.sugar, sat: item.sat, fixed: item.fixed });
      item.kcal = Math.round(base.kcal * g / base.grams);
      item.protein = Math.round(base.protein * g / base.grams);
      for (const k of ["sugar", "sat", "fixed"]) if (base[k] != null) item[k] = Math.round(base[k] * g / base.grams * 10) / 10;
    }
    if (g > 0) item.grams = g;
  }
  function setKcal(item, kcal) {
    item.kcal = Math.round(num(kcal, 9999));
    delete item.base;
  }

  const PROMPT = [
    "Du schätzt die Kalorien einer Mahlzeit für ein Ernährungstagebuch. Antworte auf Deutsch.",
    "Zerlege die Mahlzeit in ihre erkennbaren Bestandteile, höchstens 8. Schätze für jeden das Gewicht in Gramm (bei Getränken ml), die Kalorien und das Eiweiß, den gesamten Zucker und die gesättigten Fettsäuren (ges_fett) in Gramm, jeweils für die gesamte gezeigte Menge.",
    "Nutze Teller, Besteck, Hände und Verpackungen als Größenvergleich und gehe sonst von üblichen Portionen in Deutschland aus.",
    "Denke an Bratfett, Öl, Butter, Soßen und Dressing. Führe sie als eigenen Bestandteil auf, wenn sie wahrscheinlich dabei sind.",
    "Ist eine Nährwerttabelle oder ein Produktname lesbar, richte dich danach.",
    "stueck: Besteht die Mahlzeit nur aus mehreren gleichen Stücken (zum Beispiel 3 Brötchen, 2 Eier, 4 Kekse), gib deren Anzahl an, auch wenn die Person sie nennt. Die Bestandteile gelten dann für alle Stücke zusammen. Bei gemischten Tellern, Portionen oder einem einzelnen Stück ist stueck 1.",
    "frei: true nur für Gemüse, Salat und Obst ohne Zusätze, frisch, tiefgekühlt oder gekocht, sowie Tomatenmark und passierte Tomaten ohne Zuckerzusatz. Immer false für Kartoffeln, Mais, Hülsenfrüchte, Avocado, Oliven, Nüsse, Trockenobst, Saft und Smoothies.",
    "Schätze ehrlich in der Mitte, weder schön noch zu hoch. kcal_min und kcal_max geben die realistische Spanne für die ganze Mahlzeit an.",
    "name: kurzer Name der Mahlzeit, höchstens 40 Zeichen. hinweis: ein kurzer Satz, welche Angabe die Schätzung am meisten verbessern würde, oder leer.",
    "Ist nichts Essbares oder Trinkbares zu sehen, setze essen auf false und lasse bestandteile leer."
  ].join("\n");
  const SCHEMA = {
    type: "OBJECT",
    properties: {
      essen: { type: "BOOLEAN" },
      name: { type: "STRING" },
      bestandteile: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" }, gramm: { type: "NUMBER" },
            kcal: { type: "NUMBER" }, eiweiss: { type: "NUMBER" },
            zucker: { type: "NUMBER" }, ges_fett: { type: "NUMBER" }, frei: { type: "BOOLEAN" },
            bekannt: { type: "INTEGER" }, bekannt_portionen: { type: "NUMBER" }
          },
          required: ["name", "gramm", "kcal", "eiweiss", "zucker", "ges_fett", "frei", "bekannt", "bekannt_portionen"]
        }
      },
      kcal_min: { type: "NUMBER" },
      kcal_max: { type: "NUMBER" },
      stueck: { type: "INTEGER" },
      hinweis: { type: "STRING" }
    },
    required: ["essen", "name", "bestandteile", "kcal_min", "kcal_max", "stueck", "hinweis"]
  };

  function knownPrompt(known) {
    if (!known || !known.length) return "\nbekannt und bekannt_portionen sind immer 0.";
    return "\nDie Person hat eigene Punktewerte für diese Lebensmittel, die Nummern sind:\n"
      + known.map((k, i) => (i + 1) + ": " + k.name.replace(/__FOTO__/g, "")).join("\n")
      + "\nEntspricht ein Bestandteil eindeutig einem davon, setze bekannt auf die Nummer und bekannt_portionen auf die gezeigte Menge in solchen Portionen (2 Gläser = 2, halbe Portion = 0.5). Ähnliche, aber andere Lebensmittel zählen nicht (Vollkornbrot ist kein Brötchen, Weintrauben sind kein Wein). Steht in der Liste ein ganzes Gericht oder Menü und genau das ist zu sehen, führe es als einen einzigen Bestandteil auf. Sonst sind beide Felder 0.";
  }
  function buildRequest(hasPhoto, note, known) {
    const parts = [{ text: PROMPT + knownPrompt(known) }];
    if (hasPhoto) parts.push({ inline_data: { mime_type: "image/jpeg", data: "__FOTO__" } });
    // Der Platzhalter für das Foto darf im eigenen Text nicht vorkommen.
    const n = (note || "").replace(/__FOTO__/g, "").trim().slice(0, 500);
    if (n) parts.push({ text: (hasPhoto ? "Angaben der Person zur Mahlzeit: " : "Die Mahlzeit: ") + n });
    return JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA }
    });
  }

  function nutrients(b) {
    const o = b.frei === true ? { free: true } : {};
    if (typeof b.zucker === "number" && typeof b.ges_fett === "number") {
      o.sugar = Math.round(num(b.zucker, 1000) * 10) / 10;
      o.sat = Math.round(num(b.ges_fett, 1000) * 10) / 10;
    }
    return o;
  }
  function ownValue(b, known) {
    const k = (known || [])[Math.round(num(b.bekannt, 999)) - 1], n = num(b.bekannt_portionen, 50);
    return k && n > 0 ? { fixed: Math.round(k.points * n * 10) / 10, own: k.name } : {};
  }

  /**
   * Fragt die Modelle zeitversetzt: Antwortet eins nicht nach "step" ms, läuft das nächste parallel mit. Die erste
   * brauchbare Antwort gewinnt. Fehler wie Überlastung oder Verbindungsabbruch lösen sofort den nächsten Versuch aus.
   */
  function race(run, models, opt) {
    const o = Object.assign({ step: 7000, limit: 40000, pause: 600, onSlow: null }, opt);
    return new Promise(resolve => {
      let next = 0, open = 0, done = false, timer = null;
      const errors = [];
      const finish = r => { if (done) return; done = true; clearTimeout(timer); clearTimeout(end); resolve(r); };
      const fail = () => finish({ error: ["quota", "timeout", "server", "network"].find(e => errors.includes(e)) || "server" });
      const end = setTimeout(() => finish({ error: "timeout" }), o.limit);
      const launch = () => {
        if (done || next >= models.length) return;
        const m = models[next++];
        open++;
        clearTimeout(timer);
        timer = setTimeout(() => { if (done) return; if (o.onSlow) o.onSlow(); launch(); }, o.step);
        run(m).then(r => {
          open--;
          if (done) return;
          if (!r.retry) return finish(r);
          errors.push(r.error);
          if (next < models.length) { clearTimeout(timer); timer = setTimeout(launch, r.error === "network" ? o.pause : 0); }
          else if (!open) fail();
        });
      };
      launch();
    });
  }

  /** Ergebnis: {ok:true,…} oder {error, retry}. retry heißt: nächstes Modell versuchen. */
  function parseResponse(status, body, known) {
    if (status === -1) return { error: "no_key" };
    if (status === -2) return { error: "timeout", retry: true };
    if (status === 0) return { error: "network", retry: true };
    let j = null;
    try { j = JSON.parse(body); } catch (e) { /* unten behandelt */ }
    if (status !== 200) {
      if (status === 401 || status === 403 || (status === 400 && /API[_ ]key/i.test(body))) return { error: "bad_key" };
      if (status === 429) return { error: "quota", retry: true };
      return { error: "server", retry: true };
    }
    const cand = j && j.candidates && j.candidates[0];
    const text = cand && cand.content && (cand.content.parts || []).filter(p => !p.thought).map(p => p.text || "").join("");
    if (!text) return { error: "server", retry: true };
    let r;
    try { r = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch (e) { return { error: "server", retry: true }; }
    const items = (Array.isArray(r.bestandteile) ? r.bestandteile : []).slice(0, 12).map(b => Object.assign({
      name: String(b.name || "Zutat").slice(0, 60),
      grams: Math.round(num(b.gramm, 5000)),
      kcal: Math.round(num(b.kcal, 5000)),
      protein: Math.round(num(b.eiweiss, 500))
    }, nutrients(b), ownValue(b, known)));
    if (r.essen === false || !items.length) return { error: "no_food" };
    const sum = items.reduce((a, i) => a + i.kcal, 0);
    let min = Math.round(num(r.kcal_min, 20000)), max = Math.round(num(r.kcal_max, 20000));
    if (!(min > 0 && min <= sum && max >= sum)) min = max = 0;
    return { ok: true, name: String(r.name || "Mahlzeit").slice(0, 60), items, min, max, pieces: Math.max(1, Math.round(num(r.stueck, 50))), tip: String(r.hinweis || "").slice(0, 200) };
  }

  function emptyState() { return { v: 1, goal: GOAL.def, unit: "points", budget: null, extra: 0, profile: null, steps: {}, stepGoal: STEPS.def, known: KNOWN.map(k => ({ ...k })), meals: [], weights: [], draft: null }; }
  function restore(json) {
    if (!json) return emptyState();
    const s = JSON.parse(json);
    if (!s || !Array.isArray(s.meals)) throw new Error("Format");
    return Object.assign(emptyState(), s, { goal: clampGoal(s.goal, s.profile) });
  }

  function week(state, endKey) {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const key = addDays(endKey, -i), d = day(state, key);
      days.push({ key, eaten: d.eaten, points: d.points, protein: d.protein, logged: d.meals.length > 0 });
    }
    const l = days.filter(d => d.logged);
    const avg = k => l.length ? Math.round(l.reduce((a, d) => a + d[k], 0) / l.length) : 0;
    return { days, avg: avg("eaten"), avgPoints: avg("points"), logged: l.length };
  }
  // ---------- Schritte ----------
  const STEPS = { def: 8000, min: 1000, max: 30000 };
  function parseStepGoal(v) {
    const n = Math.round(num(v, 999999) / 100) * 100;
    return n ? Math.min(Math.max(n, STEPS.min), STEPS.max) : STEPS.def;
  }
  /** Übernimmt gelesene Tageswerte. Ältere Tage bleiben erhalten, auch wenn Health Connect sie nicht mehr herausgibt. */
  function mergeSteps(state, days, todayKey) {
    const old = JSON.stringify(state.steps);
    const next = Object.assign({ [todayKey]: 0 }, state.steps);
    for (const [k, v] of Object.entries(days || {})) if (/^\d{4}-\d\d-\d\d$/.test(k)) next[k] = Math.round(num(v, 200000));
    state.steps = next;
    return JSON.stringify(next) !== old;
  }
  function weekSteps(state, endKey) {
    const days = [];
    for (let i = 6; i >= 0; i--) { const key = addDays(endKey, -i), n = state.steps[key]; days.push({ key, steps: n || 0, logged: n != null }); }
    const l = days.filter(d => d.logged);
    return { days, avg: l.length ? Math.round(l.reduce((a, d) => a + d.steps, 0) / l.length) : 0, logged: l.length };
  }
  function setWeight(state, key, kg) {
    const v = Math.round(num(kg, 400) * 10) / 10;
    if (v < 30) return false;
    state.weights = state.weights.filter(w => w.day !== key).concat({ day: key, kg: v }).sort((a, b) => a.day < b.day ? -1 : 1);
    return true;
  }

  const api = { GOAL, MODELS, dayKey, parseDay, addDays, num, restKcal, minGoal, parseProfile, suggest, clampGoal, factor, parseCount, stepCount, itemPoints, rough, pointsFor, budget, minBudget, parseBudget, parseExtra, extraLeft, parsePoints, KNOWN, totals, day, setGrams, setKcal, buildRequest, parseResponse, race, emptyState, restore, week, parseStepGoal, mergeSteps, weekSteps, setWeight };
  if (typeof module !== "undefined") module.exports = api; else root.Core = api;
})(this);
