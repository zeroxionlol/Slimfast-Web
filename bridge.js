/* Ersatz für die Android-Hülle: stellt dieselbe Schnittstelle "Native" mit Browser-Mitteln bereit. */
"use strict";
(() => {
  const DB = "slimfast.tagebuch", KEY = "slimfast.schluessel", PENDING = "slimfast.foto", PHOTOS = "slimfast-fotos";
  const API = "https://generativelanguage.googleapis.com/v1beta/models/";
  const valid = id => /^p\d{1,20}$/.test(id);
  const path = id => new URL("photo/" + id, document.baseURI).href;
  const urls = new Map(); // Fotos dieser Sitzung direkt aus dem Speicher, ältere liefert der Service Worker
  const get = k => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const del = k => { try { localStorage.removeItem(k); } catch (e) { /* ohne Speicher gibt es nichts zu löschen */ } };

  function load(blob) {
    return new Promise((ok, fail) => {
      const u = URL.createObjectURL(blob), img = new Image();
      img.onload = () => { URL.revokeObjectURL(u); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(u); fail(new Error("Bild")); };
      img.src = u;
    });
  }
  /** Verkleinert ein Bild. Die Drehung aus den Kameradaten übernimmt der Browser beim Zeichnen. */
  async function resize(blob, side, quality) {
    const img = await load(blob), f = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * f));
    c.height = Math.max(1, Math.round(img.naturalHeight * f));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise(r => c.toBlob(r, "image/jpeg", quality));
    c.width = c.height = 0; // Safari gibt den Bildspeicher sonst erst spät frei
    if (!out) throw new Error("JPEG");
    return out;
  }
  async function store(id, blob) {
    const cache = await caches.open(PHOTOS);
    await cache.put(path(id), new Response(blob, { headers: { "Content-Type": "image/jpeg" } }));
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    urls.set(id, URL.createObjectURL(blob));
  }
  async function read(id) {
    const r = await (await caches.open(PHOTOS)).match(path(id));
    return r ? r.blob() : null;
  }
  const base64 = blob => new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = fail;
    r.readAsDataURL(blob);
  });

  function choose(camera) {
    const i = document.createElement("input");
    i.type = "file"; i.accept = "image/*"; i.hidden = true;
    if (camera) i.setAttribute("capture", "environment");
    i.onchange = async () => {
      const f = i.files[0];
      i.remove();
      if (!f) return;
      try {
        const id = "p" + Date.now();
        await store(id, await resize(f, 1024, .82));
        set(PENDING, id);
        window.onPhoto();
      } catch (e) { window.onPhotoError("unreadable"); }
    };
    document.querySelectorAll("body>input[type=file]").forEach(x => x.remove());
    document.body.append(i);
    i.click();
  }

  async function call(model, json, photo) {
    const key = get(KEY);
    if (!key) return [-1, ""];
    if (!/^[a-z0-9.-]+$/.test(model)) return [0, "model"];
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30000);
    try {
      if (valid(photo)) {
        const b = await read(photo);
        if (!b) return [0, "Foto fehlt"];
        json = json.replace("__FOTO__", await base64(b));
      }
      const r = await fetch(API + model + ":generateContent", {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: json, signal: stop.signal, referrerPolicy: "no-referrer"
      });
      return [r.status, await r.text()];
    } catch (e) { return [stop.signal.aborted ? -2 : 0, String(e && e.message)]; }
    finally { clearTimeout(timer); }
  }

  window.Native = {
    web: true,
    load: () => get(DB),
    save: json => set(DB, json),
    quarantine: () => { set(DB + ".defekt", get(DB)); del(DB); },
    hasKey: () => !!get(KEY),
    // Beim Einfügen rutschen leicht Leerzeichen oder unsichtbare Zeichen mit, die ein HTTP-Kopf nicht erlaubt.
    setKey: k => { const v = k.replace(/[^\x21-\x7e]/g, ""); return !!v && set(KEY, v); },
    clearKey: () => del(KEY),
    takePending: () => { const id = get(PENDING); del(PENDING); return id; },
    photoUrl: id => urls.get(id) || path(id),
    shrinkPhoto: async id => { try { const b = await read(id); if (b) await store(id, await resize(b, 768, .76)); } catch (e) { /* das größere Foto bleibt */ } },
    keepPhotos: async json => {
      try {
        const keep = new Set(JSON.parse(json).concat(get(PENDING)).filter(Boolean).map(path)), cache = await caches.open(PHOTOS);
        for (const r of await cache.keys()) if (!keep.has(r.url)) await cache.delete(r);
      } catch (e) { /* lieber nichts löschen */ }
    },
    takePhoto: () => choose(true),
    pickPhoto: () => choose(false),
    openKeyPage: () => window.open("https://aistudio.google.com/apikey", "_blank", "noopener"),
    gemini: (id, model, json, photo) => { call(model, json, photo).then(([s, b]) => window.onGemini(id, s, b)); }
  };

  // Safari lässt die Seite nach dem Schließen der Tastatur manchmal verschoben stehen.
  document.addEventListener("focusout", () => setTimeout(() => { if (!/INPUT|TEXTAREA/.test(document.activeElement.tagName)) window.scrollTo(0, 0); }, 60));

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // ---------- Start ----------
  function start() { const s = document.createElement("script"); s.src = "app.js"; document.body.append(s); }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  if (!ios || installed) return start();
  // Safari und die App auf dem Home-Bildschirm haben getrennte Speicher. Darum erst installieren, dann einrichten.
  document.getElementById("app").append(document.getElementById("install").content.cloneNode(true));
  document.getElementById("trotzdem").onclick = () => { document.getElementById("app").replaceChildren(); start(); };
})();
