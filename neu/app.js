/* FreshPantry – App-Logik */
import {
  initializeApp, getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator,
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, writeBatch,
  arrayUnion, arrayRemove, deleteField,
} from './vendor/fb-core.js';

const L = window.Lib;
const CFG = window.FP_CONFIG || {};
const APP_VERSION = '2.0.7';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem('fp.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('fp.' + k, JSON.stringify(v)); } catch (e) {} },
};
const rid = (n = 20) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };
const todayIso = () => L.iso(new Date());
const MON = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
const fDate = (s) => { if (!s) return '–'; const d = L.parseIso(s); return d.getDate() + '. ' + MON[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''); };
const vibrate = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

/* ---------- Icons ---------- */
const P = {
  box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  img: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  bar: '<path d="M4 6v12M7 6v12M10 6v12M14 6v12M16 6v12M20 6v12"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
};
const ic = (n) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + P[n] + '</svg>';

/* ---------- Zustand ---------- */
const S = {
  tab: 'pantry', uid: null, name: LS.get('name', ''), houses: {}, cur: LS.get('cur', null), items: {}, itemsFor: null,
  filter: 'all', sort: LS.get('sort', 'expiry'), q: '', theme: LS.get('theme', 'auto'), sync: 'wait', ready: false, housesReady: false,
};
let app, auth, db;
let unsubItems = null;

/* ---------- Theme ---------- */
function applyTheme() {
  let mode = S.theme;
  if (mode === 'auto') mode = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.classList.toggle('lt', mode === 'light');
  const m = $('meta[name=theme-color]'); if (m) m.content = mode === 'light' ? '#ffffff' : '#000000';
}
applyTheme();
try { matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme); } catch (e) {}

/* ---------- Toast ---------- */
let toastT;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button id="undoBtn">Rückgängig</button>' : '');
  t.classList.add('show');
  if (undo) $('#undoBtn').onclick = () => { undo(); t.classList.remove('show'); };
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), undo ? 6000 : 3200);
}

/* ---------- Firebase ---------- */
function setSync(s) { S.sync = s; const el = $('#syncPill'); if (el) el.outerHTML = syncPill(); }
function syncPill() {
  const map = { on: ['on', 'Live'], wait: ['wait', 'Verbinde …'], off: ['off', 'Offline'], err: ['off', 'Fehler'] };
  const [c, t] = map[S.sync] || map.wait;
  return '<button class="sync" id="syncPill" data-act="syncinfo"><span class="dot ' + c + '"></span>' + t + '</button>';
}
async function initFirebase() {
  app = initializeApp(CFG.firebase);
  auth = getAuth(app);
  const emu = LS.get('emu', null);
  try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }), ignoreUndefinedProperties: true });
  } catch (e) { db = initializeFirestore(app, { ignoreUndefinedProperties: true }); }
  if (emu) { connectAuthEmulator(auth, 'http://' + emu.host + ':' + emu.auth, { disableWarnings: true }); connectFirestoreEmulator(db, emu.host, emu.fs); }
  onAuthStateChanged(auth, (u) => {
    if (!u) return;
    S.uid = u.uid;
    afterAuth();
  });
  // angemeldet bleiben (anonym, kostenlos); offline beim allerersten Start → später erneut
  const tryLogin = () => { if (!auth.currentUser) signInAnonymously(auth).catch((e) => { console.warn('Anmeldung', e.code); setSync(navigator.onLine ? 'err' : 'off'); if (e.code === 'auth/admin-restricted-operation' || e.code === 'auth/operation-not-allowed') S.authBlocked = true; render(); }); };
  await auth.authStateReady?.();
  tryLogin();
  addEventListener('online', () => { tryLogin(); if (S.sync === 'off') setSync('wait'); });
  addEventListener('offline', () => setSync('off'));
}

let unsubHouses = null;
function afterAuth() {
  if (unsubHouses) return;
  const q = query(collection(db, 'households'), where('members', 'array-contains', S.uid));
  unsubHouses = onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    const next = {};
    snap.forEach((d) => { next[d.id] = Object.assign({ id: d.id }, d.data()); });
    S.houses = next;
    if (!snap.metadata.fromCache) { S.housesReady = true; setSync('on'); }
    else if (!navigator.onLine) setSync('off');
    if (!S.cur || !S.houses[S.cur]) {
      const ids = Object.keys(S.houses).sort((a, b) => (S.houses[a].created || 0) - (S.houses[b].created || 0));
      if (ids.length) selectHouse(ids[0], true); else if (S.housesReady || snap.size) { S.cur = null; if (unsubItems) { unsubItems(); unsubItems = null; } S.items = {}; }
    } else if (S.itemsFor !== S.cur) selectHouse(S.cur, true);
    S.ready = S.housesReady || snap.size > 0;
    render();
    if (S.housesReady) { handleJoin(); maybeOnboard(); }
  }, (err) => { console.error('households', err); setSync('err'); });
}
function selectHouse(hid, quiet) {
  if (S.itemsFor === hid && unsubItems) { S.cur = hid; LS.set('cur', hid); return; }
  if (unsubItems) unsubItems();
  S.cur = hid; LS.set('cur', hid); S.itemsFor = hid; S.items = {};
  unsubItems = onSnapshot(collection(db, 'households', hid, 'items'), (snap) => {
    selectHouse.tries = 0;
    snap.docChanges().forEach((c) => {
      if (c.type === 'removed') delete S.items[c.doc.id];
      else S.items[c.doc.id] = Object.assign({ id: c.doc.id }, c.doc.data());
    });
    render();
  }, (err) => {
    console.warn('items', err.code);
    // z. B. Haushalt gerade erst angelegt und noch nicht auf dem Server → kurz warten, neu verbinden
    if (S.itemsFor === hid) { unsubItems = null; S.itemsFor = null; const tries = (selectHouse.tries = (selectHouse.tries || 0) + 1); if (tries < 8) setTimeout(() => { if (S.cur === hid && !S.itemsFor) selectHouse(hid, true); }, 800 * tries); else toast('Kein Zugriff auf diesen Haushalt.'); }
  });
  if (!quiet) render();
}
const house = () => S.houses[S.cur] || null;
const itemRef = (id) => doc(db, 'households', S.cur, 'items', id);

/* Schreiben: offline sofort lokal, Firestore synchronisiert selbst */
function saveItem(id, data) {
  const d = Object.assign({}, data, { upd: Date.now() });
  delete d.id;
  S.items[id] = Object.assign({ id }, d); render();
  setDoc(itemRef(id), d).catch((e) => { console.error(e); toast(e.code === 'permission-denied' ? 'Keine Berechtigung.' : 'Speichern fehlgeschlagen.'); });
}
function patchItem(id, patch) {
  if (!S.items[id]) return;
  patch.upd = Date.now();
  Object.assign(S.items[id], patch); render();
  updateDoc(itemRef(id), patch).catch((e) => console.error(e));
}
function removeItem(id) {
  delete S.items[id]; render();
  deleteDoc(itemRef(id)).catch((e) => console.error(e));
}

/* ---------- Haushalte ---------- */
async function createHouse(name, quiet) {
  const hid = rid(20);
  const data = { name: name || 'Mein Zuhause', members: [S.uid], memberNames: { [S.uid]: S.name || 'Ich' }, joinKey: rid(16), created: Date.now() };
  S.houses[hid] = Object.assign({ id: hid }, data);
  S.cur = hid; LS.set('cur', hid); S.items = {}; render();
  const w = setDoc(doc(db, 'households', hid), data);
  try { await Promise.race([w, new Promise((r) => setTimeout(r, 4000))]); } catch (e) { console.error(e); toast('Haushalt konnte nicht angelegt werden.'); }
  selectHouse(hid, true); render();
  if (!quiet) toast('„' + data.name + '“ angelegt');
  return hid;
}
function inviteLink(h) { return location.origin + location.pathname + '?join=' + h.id + '.' + h.joinKey; }
let joinTried = false;
const JOIN = new URLSearchParams(location.search).get('join');
async function handleJoin() {
  if (joinTried) return; joinTried = true;
  const p = JOIN;
  if (!p) return;
  history.replaceState(null, '', location.pathname);
  const [hid, key] = p.split('.');
  if (!hid || !key) return toast('Einladungslink ist unvollständig.');
  if (S.houses[hid]) { selectHouse(hid); return toast('Du bist schon in „' + S.houses[hid].name + '“.'); }
  if (!S.name) await askName();
  try {
    await updateDoc(doc(db, 'households', hid), { members: arrayUnion(S.uid), ['memberNames.' + S.uid]: S.name || 'Gast', joinAttempt: key });
    selectHouse(hid);
    toast('Beigetreten – ihr seht jetzt dieselben Vorräte');
  } catch (e) {
    console.error(e);
    toast(e.code === 'permission-denied' || e.code === 'not-found' ? 'Einladung ungültig oder abgelaufen.' : 'Beitreten fehlgeschlagen – bitte online nochmal öffnen.');
    if (!Object.keys(S.houses).length) setTimeout(() => maybeOnboard(true), 1500);
  }
}
async function leaveHouse(hid) {
  const h = S.houses[hid]; if (!h) return;
  const last = (h.members || []).length <= 1;
  try {
    if (last) {
      const snap = await getDocs(collection(db, 'households', hid, 'items'));
      let b = writeBatch(db), n = 0;
      for (const d of snap.docs) { b.delete(d.ref); if (++n % 400 === 0) { await b.commit(); b = writeBatch(db); } }
      const ps = await getDocs(collection(db, 'households', hid, 'products'));
      for (const d of ps.docs) { b.delete(d.ref); if (++n % 400 === 0) { await b.commit(); b = writeBatch(db); } }
      await b.commit();
      await deleteDoc(doc(db, 'households', hid));
    } else {
      await updateDoc(doc(db, 'households', hid), { members: arrayRemove(S.uid), ['memberNames.' + S.uid]: deleteField() });
    }
    delete S.houses[hid];
    if (S.cur === hid) { S.cur = null; S.itemsFor = null; if (unsubItems) { unsubItems(); unsubItems = null; } S.items = {}; const ids = Object.keys(S.houses); if (ids.length) selectHouse(ids[0], true); }
    render(); toast(last ? 'Haushalt gelöscht' : 'Haushalt verlassen');
  } catch (e) { console.error(e); toast('Das hat nicht geklappt – bist du online?'); }
}

/* ---------- Onboarding ---------- */
let onboarded = false;
function maybeOnboard(force) {
  if (onboarded || Object.keys(S.houses).length || (JOIN && !force)) return;
  onboarded = true;
  const sh = openSheet('<div class="grab"></div><div class="sh-b"><div style="font-size:44px;margin:8px 0">🥑</div><h3 style="margin:0 0 6px;font-size:24px">Willkommen bei FreshPantry</h3>' +
    '<p class="muted" style="margin:0 0 8px">Behalte im Blick, was du zu Hause hast und wann es abläuft.</p>' +
    '<label class="f" for="obName">Dein Name</label><input class="in" id="obName" autocomplete="given-name" placeholder="z. B. Dominik" value="' + esc(S.name) + '">' +
    '<label class="f" for="obHouse">Name deines Haushalts</label><input class="in" id="obHouse" placeholder="Mein Zuhause" value="Mein Zuhause">' +
    '<div class="btns" style="margin-top:22px"><button class="btn" data-act="obgo">Los geht’s</button></div>' +
    '<div id="obOld"></div>' +
    '<p class="muted" style="font-size:13px">Jemand hat dich eingeladen? Öffne einfach den Einladungslink.</p></div>', { name: 'onboard', lock: true });
  checkOldData().then((n) => {
    const box = $('#obOld', sh); if (!box || !n) return;
    box.innerHTML = '<div class="hint"><span style="font-size:22px">📦</span><div><b>' + n + ' Produkte aus der alten Version gefunden.</b><br>Die kannst du mit übernehmen.</div></div><div class="btns"><button class="btn sec" data-act="obmigrate">Name speichern & alte Daten übernehmen</button></div>';
  });
}
function askName() {
  return new Promise((res) => {
    openSheet('<div class="grab"></div><div class="sh-b"><h3 style="margin:6px 0 6px;font-size:22px">Wie heißt du?</h3><p class="muted" style="margin:0 0 12px">Damit die anderen im Haushalt sehen, wer etwas eingetragen hat.</p>' +
      '<input class="in" id="nmIn" placeholder="Dein Name" autocomplete="given-name"><div class="btns"><button class="btn" data-act="nmok">Weiter</button></div></div>', { name: 'name', lock: true, onClose: res });
    setTimeout(() => $('#nmIn') && $('#nmIn').focus(), 300);
  });
}

/* ---------- Ansicht: Vorrat ---------- */
const FILTERS = [['all', 'Alle'], ['soon', 'Bald ablaufend'], ['opened', 'Geöffnet'], ['fridge', '❄️ Kühlschrank'], ['pantry', '🗄️ Vorratsschrank'], ['freezer', '🧊 Gefrierfach']];
const SORTS = [['expiry', 'Läuft zuerst ab'], ['opened', 'Am längsten geöffnet'], ['name', 'Name (A–Z)'], ['fill', 'Füllstand'], ['new', 'Zuletzt hinzugefügt']];
function itemsList() { return Object.values(S.items); }
function vPantry() {
  const h = house();
  const top = '<div class="top"><button class="hh" data-act="houses" aria-label="Haushalt wechseln"><span>' + esc(h ? h.name : 'FreshPantry') + '</span>' + (h ? ic('down') : '') + '</button>' + syncPill() + '</div>';
  if (!S.ready || (!h && !S.housesReady)) {
    if (S.authBlocked) return top + '<div class="empty"><div class="e">🔒</div><b>Anmeldung ist noch nicht eingeschaltet</b>Im Firebase-Projekt muss „Anonyme Anmeldung“ aktiviert werden (siehe Anleitung).</div>';
    return top + '<div class="empty"><div class="spin" style="margin:0 auto 14px"></div>Vorräte werden geladen …</div>';
  }
  if (!h) return top + '<div class="empty"><div class="e">🏠</div><b>Noch kein Haushalt</b>Lege einen an oder öffne einen Einladungslink.<div class="btns" style="max-width:280px;margin:18px auto 0"><button class="btn" data-act="newhouse">Haushalt anlegen</button></div></div>';
  const all = itemsList();
  const st = all.map((it) => [it, L.status(it)]);
  const nBad = st.filter(([, s]) => s.level === 'bad').length;
  const nSoon = st.filter(([, s]) => s.level === 'warn').length;
  const nOpen = all.filter((it) => it.openedAt).length;
  const count = all.reduce((a, it) => a + (it.qty || 1), 0);
  let hh = top;
  hh += '<div class="hero"><div class="lbl">Im Vorrat</div><div class="big">' + count + ' ' + (count === 1 ? 'Produkt' : 'Produkte') + '</div>' +
    '<div class="sub ' + (nBad ? 'c-bad' : nSoon ? 'c-warn' : 'c-ok') + '">' + (nBad ? nBad + ' abgelaufen' + (nSoon ? ' · ' + nSoon + ' bald' : '') : nSoon ? nSoon + (nSoon === 1 ? ' läuft' : ' laufen') + ' in den nächsten 3 Tagen ab' : all.length ? 'Alles frisch' : 'Leg los mit dem Plus unten') + '</div></div>';
  if (all.length) {
    hh += '<div class="stats">' +
      '<button class="stat' + (S.filter === 'bad' ? ' on' : '') + '" data-filter="bad"><b class="c-bad">' + nBad + '</b><span>Abgelaufen</span></button>' +
      '<button class="stat' + (S.filter === 'soon' ? ' on' : '') + '" data-filter="soon"><b class="c-warn">' + nSoon + '</b><span>Bald fällig</span></button>' +
      '<button class="stat' + (S.filter === 'opened' ? ' on' : '') + '" data-filter="opened"><b class="c-open">' + nOpen + '</b><span>Geöffnet</span></button></div>';
    hh += '<input class="search" id="q" type="search" placeholder="Suchen" value="' + esc(S.q) + '" autocomplete="off">';
    hh += '<div class="chips">' + FILTERS.map(([id, n]) => '<button class="chip' + (S.filter === id ? ' on' : '') + '" data-filter="' + id + '">' + esc(n) + '</button>').join('') + '</div>';
  }
  let list = st.filter(([it, s]) => {
    const f = S.filter;
    if (f === 'soon' && s.level === 'ok') return false;
    if (f === 'bad' && s.level !== 'bad') return false;
    if (f === 'opened' && !it.openedAt) return false;
    if ((f === 'fridge' || f === 'pantry' || f === 'freezer') && it.loc !== f) return false;
    if (S.q) { const q = S.q.toLowerCase(); if (!((it.name || '') + ' ' + (it.brand || '') + ' ' + L.cat(it.cat).name).toLowerCase().includes(q)) return false; }
    return true;
  });
  const by = {
    expiry: (a, b) => a[1].days - b[1].days || String(a[0].name).localeCompare(b[0].name),
    opened: (a, b) => (a[0].openedAt ? 0 : 1) - (b[0].openedAt ? 0 : 1) || String(a[0].openedAt || '').localeCompare(String(b[0].openedAt || '')) || a[1].days - b[1].days,
    name: (a, b) => String(a[0].name).localeCompare(b[0].name, 'de'),
    fill: (a, b) => (a[0].fill ?? 100) - (b[0].fill ?? 100) || a[1].days - b[1].days,
    new: (a, b) => (b[0].at || 0) - (a[0].at || 0),
  }[S.sort] || ((a, b) => a[1].days - b[1].days);
  list.sort(by);
  if (all.length) hh += '<div class="sec-h" style="margin-top:14px"><h2>' + (list.length === all.length ? 'Alle Produkte' : list.length + ' von ' + all.length) + '</h2><button class="sortbtn" data-act="sort">' + ic('sort') + esc(SORTS.find((s) => s[0] === S.sort)[1]) + '</button></div>';
  if (!all.length) hh += '<div class="empty"><div class="e">🧺</div><b>Noch nichts im Vorrat</b>Tippe auf das Plus und scanne den Barcode eines Produkts – Name und Haltbarkeit werden automatisch ausgefüllt.</div>';
  else if (!list.length) hh += '<div class="empty"><b>Nichts gefunden</b>Andere Filter probieren.</div>';
  else hh += '<div class="list" id="list">' + list.map(([it, s]) => itemRow(it, s)).join('') + '</div>' +
    '<p class="muted" style="font-size:13px;text-align:center;margin-top:18px">← Nach links wischen = aufgebraucht · Nach rechts wischen = bearbeiten →</p>';
  return hh;
}
function thumb(it) {
  return '<div class="th">' + (it.img ? '<img src="' + esc(it.img) + '" alt="" loading="lazy" decoding="async">' : L.cat(it.cat).e) + '</div>';
}
function itemRow(it, s) {
  const fill = it.fill ?? 100;
  let sub = esc(L.loc(it.loc).name);
  if (s.byOpen) sub += ' · <span class="c-open">geöffnet, noch ' + esc(L.daysLabel(s.days)) + '</span>';
  else if (it.openedAt) sub += ' · <span class="c-open">geöffnet ' + esc(openedLabel(it.openedAt)) + '</span>';
  else sub += ' · MHD ' + esc(fDate(it.expiry));
  return '<div class="sw" data-id="' + esc(it.id) + '"><div class="sw-bg"><span class="l">' + ic('pen') + 'Bearbeiten</span><span class="r">Aufgebraucht' + ic('check') + '</span></div>' +
    '<div class="it" data-open="' + esc(it.id) + '">' + thumb(it) +
    '<div class="it-m"><div class="it-t">' + ((it.qty || 1) > 1 ? (it.qty) + '× ' : '') + esc(it.name || 'Ohne Namen') + '</div><div class="it-s">' + sub + '</div>' +
    '<div class="fill" role="group" aria-label="Füllstand">' + [100, 75, 50, 25].map((p) => '<button data-fill="' + p + '" data-id="' + esc(it.id) + '" class="' + (fill === p ? 'on' : '') + '">' + p + '%</button>').join('') + '</div></div>' +
    '<div class="days"><span class="badge ' + (s.level === 'ok' ? '' : s.level) + '">' + esc(L.shortDays(s.days)) + '</span></div></div></div>';
}
function openedLabel(d) { const n = -L.daysBetween(new Date(), L.parseIso(d)); return n <= 0 ? 'heute' : n === 1 ? 'gestern' : 'vor ' + n + ' Tagen'; }

/* ---------- Ansicht: Mehr ---------- */
function vMore() {
  const h = house();
  let x = '<div class="top"><h1>Mehr</h1>' + syncPill() + '</div>';
  x += '<div class="sec-h"><h2>Haushalte</h2><button data-act="newhouse">+ Neu</button></div><div class="card">' +
    (Object.values(S.houses).sort((a, b) => (a.created || 0) - (b.created || 0)).map((hs) => '<button class="set" data-house="' + esc(hs.id) + '"><span>' + esc(hs.name) + '<small>' + (hs.members || []).length + ' ' + ((hs.members || []).length === 1 ? 'Mitglied' : 'Mitglieder') + '</small></span><span class="v">' + (hs.id === S.cur ? '<span class="st ok">Aktiv</span>' : 'Wechseln') + '</span></button>').join('') || '<p class="muted">Noch keiner.</p>') + '</div>';
  if (h) {
    x += '<div class="sec-h"><h2>' + esc(h.name) + '</h2></div><div class="card">' +
      '<button class="set" data-act="invite"><span>Jemanden einladen<small>Link teilen – ihr seht dann dieselben Vorräte</small></span><span class="v">' + ic('link').replace('<svg', '<svg style="width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:2"') + '</span></button>' +
      '<button class="set" data-act="members"><span>Mitglieder</span><span class="v">' + esc(Object.values(h.memberNames || {}).join(', ')) + '</span></button>' +
      '<button class="set" data-act="renamehouse"><span>Umbenennen</span><span class="v">' + esc(h.name) + '</span></button>' +
      '<button class="set" data-act="leave"><span class="c-bad">' + ((h.members || []).length <= 1 ? 'Haushalt löschen' : 'Haushalt verlassen') + '</span></button></div>';
  }
  x += '<div class="sec-h"><h2>Ich</h2></div><div class="card"><button class="set" data-act="rename"><span>Mein Name</span><span class="v">' + esc(S.name || '–') + '</span></button></div>';
  x += '<div class="sec-h"><h2>Darstellung</h2></div><div class="seg" role="group" aria-label="Farbschema">' + [['auto', 'Automatisch'], ['dark', 'Dunkel'], ['light', 'Hell']].map(([id, n]) => '<button class="' + (S.theme === id ? 'on' : '') + '" data-theme="' + id + '">' + n + '</button>').join('') + '</div>';
  x += '<div class="sec-h"><h2>App</h2></div><div class="card">' +
    '<button class="set" data-act="migrate"><span>Alte Daten übernehmen<small>Vorräte aus der ersten FreshPantry-Version</small></span><span class="v">' + (LS.get('migrated', false) ? '<span class="st ok">Erledigt</span>' : '') + '</span></button>' +
    '<button class="set" data-act="aiinfo"><span>KI-Erkennung<small>Gemini über dein Firebase-Projekt, kostenlos</small></span><span class="v">' + (CFG.recaptchaKey ? '<span class="st ok">Bereit</span>' : '<span class="st w">Einrichten</span>') + '</span></button>' +
    '<button class="set" data-act="checkupdate"><span>Nach Updates suchen</span><span class="v">Version ' + APP_VERSION + '</span></button></div>';
  x += '<p class="muted" style="font-size:13px;margin-top:24px">FreshPantry · Barcode-Daten von <a href="https://world.openfoodfacts.org" style="color:inherit">Open Food Facts</a> (ODbL). MHD-Erkennung läuft auf deinem Gerät.</p>';
  return x;
}

/* ---------- Rendering ---------- */
function render() {
  const root = $('#app');
  if (!root) return;
  if (swipeActive) { renderPending = true; return; }
  const y = window.scrollY;
  const focused = document.activeElement && root.contains(document.activeElement) ? document.activeElement.id : null;
  const caret = focused && document.activeElement.selectionStart;
  root.innerHTML = S.tab === 'more' ? vMore() : vPantry();
  if (focused && $('#' + focused)) { const f = $('#' + focused); f.focus(); try { f.setSelectionRange(caret, caret); } catch (e) {} }
  window.scrollTo(0, y);
  renderTabs();
}
let renderPending = false;
function renderTabs() {
  $('#tabs').innerHTML = '<button class="tab' + (S.tab === 'pantry' ? ' on' : '') + '" data-tab="pantry">' + ic('box') + '<span>Vorrat</span></button>' +
    '<div><button class="fab" data-act="add" aria-label="Produkt hinzufügen">' + ic('plus') + '</button></div>' +
    '<button class="tab' + (S.tab === 'more' ? ' on' : '') + '" data-tab="more">' + ic('more') + '<span>Mehr</span></button>';
}

/* ---------- Wischen (Pointer Events, Richtungssperre, flüssig per transform) ---------- */
let swipeActive = false;
function initSwipe() {
  let st = null;
  const TH = () => Math.min(120, window.innerWidth * 0.28);
  document.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.it'); if (!card || e.button > 0 || e.target.closest('.fill')) return;
    st = { card, wrap: card.parentElement, x0: e.clientX, y0: e.clientY, dx: 0, lock: null, id: e.pointerId, t0: performance.now(), raf: 0 };
  }, { passive: true });
  document.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x0, dy = e.clientY - st.y0;
    if (!st.lock) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      st.lock = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      if (st.lock === 'y') { st = null; return; }
      swipeActive = true;
      try { st.card.setPointerCapture(e.pointerId); } catch (er) {}
      st.card.classList.remove('anim');
      st.wrap.querySelector('.sw-bg').style.opacity = '1';
    }
    st.dx = dx;
    if (!st.raf) st.raf = requestAnimationFrame(() => {
      if (!st) return;
      st.raf = 0;
      st.card.style.transform = 'translate3d(' + st.dx + 'px,0,0)';
      const side = st.dx > 0 ? 'edit' : 'del';
      if (st.wrap.dataset.side !== side) st.wrap.dataset.side = side;
      const armed = Math.abs(st.dx) > TH();
      if (armed !== st.wrap.classList.contains('armed')) { st.wrap.classList.toggle('armed', armed); if (armed) vibrate(8); }
    });
  }, { passive: true });
  const end = (e) => {
    if (!st || (e && e.pointerId !== st.id)) return;
    const s = st; st = null;
    if (s.raf) cancelAnimationFrame(s.raf);
    if (s.lock !== 'x') return;
    const v = s.dx / Math.max(1, performance.now() - s.t0); // px/ms
    const go = Math.abs(s.dx) > TH() || (Math.abs(s.dx) > 50 && Math.abs(v) > 0.6);
    suppressClick = true; setTimeout(() => (suppressClick = false), 80);
    if (go && s.dx > 0) {
      // nach rechts: zurückschnappen und Bearbeiten öffnen
      vibrate(10);
      s.card.classList.add('anim');
      s.card.style.transform = 'translate3d(0,0,0)';
      s.wrap.classList.remove('armed');
      const it = S.items[s.wrap.dataset.id];
      setTimeout(() => { s.wrap.querySelector('.sw-bg').style.opacity = '0'; swipeActive = false; if (renderPending) { renderPending = false; render(); } }, 280);
      if (it) setTimeout(() => editor(JSON.parse(JSON.stringify(it)), { isNew: false }), 120);
    } else if (go) {
      const dir = -1;
      s.card.classList.add('out');
      s.card.style.transform = 'translate3d(' + dir * window.innerWidth + 'px,0,0)';
      const h = s.wrap.offsetHeight;
      s.wrap.style.height = h + 'px';
      setTimeout(() => { s.wrap.classList.add('gone'); s.wrap.style.height = '0px'; s.wrap.style.marginBottom = '-8px'; }, 160);
      setTimeout(() => { swipeActive = false; consumed(s.wrap.dataset.id); }, 380);
    } else {
      s.card.classList.add('anim');
      s.card.style.transform = 'translate3d(0,0,0)';
      s.wrap.classList.remove('armed');
      setTimeout(() => { s.wrap.querySelector('.sw-bg').style.opacity = '0'; swipeActive = false; if (renderPending) { renderPending = false; render(); } }, 280);
    }
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', (e) => {
    if (!st || e.pointerId !== st.id) return;
    if (st.lock === 'x') { st.dx = 0; end(e); } else st = null;
  });
}
let suppressClick = false;
function consumed(id) {
  renderPending = false;
  const it = S.items[id]; if (!it) return render();
  vibrate(15);
  const before = JSON.parse(JSON.stringify(it));
  if ((it.qty || 1) > 1) {
    patchItem(id, { qty: it.qty - 1 });
    toast('1× ' + it.name + ' aufgebraucht – noch ' + (it.qty) + '× da', () => patchItem(id, { qty: before.qty }));
  } else {
    removeItem(id);
    toast('„' + (it.name || 'Produkt') + '“ aufgebraucht', () => saveItem(id, before));
  }
}
function setFill(id, p) {
  const it = S.items[id]; if (!it) return;
  const patch = { fill: p };
  if (p < 100 && !it.openedAt) patch.openedAt = todayIso();
  if (p === 100) patch.openedAt = null;
  vibrate(5);
  patchItem(id, patch);
}

/* ---------- Sheets ---------- */
const sheets = [];
function openSheet(html, opts = {}) {
  const scrim = document.createElement('div'); scrim.className = 'scrim';
  const sh = document.createElement('div'); sh.className = 'sheet' + (opts.full ? ' full' : ''); sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true');
  sh.innerHTML = html;
  document.body.append(scrim, sh);
  document.body.style.overflow = 'hidden';
  void sh.offsetHeight; scrim.classList.add('show'); sh.classList.add('show');
  const rec = { sh, scrim, onClose: opts.onClose, name: opts.name, lock: opts.lock };
  sheets.push(rec);
  scrim.onclick = () => { if (!rec.lock) closeSheet(); };
  if (sheets.length === 1) history.pushState({ sheet: 1 }, '');
  return sh;
}
function closeSheet(fromPop) {
  const rec = sheets.pop(); if (!rec) return;
  rec.sh.classList.remove('show'); rec.scrim.classList.remove('show');
  setTimeout(() => { rec.sh.remove(); rec.scrim.remove(); }, 280);
  if (!sheets.length) { document.body.style.overflow = ''; if (!fromPop && history.state && history.state.sheet) { ignorePop++; history.back(); } }
  if (rec.onClose) rec.onClose();
}
const topSheet = () => sheets[sheets.length - 1];
let ignorePop = 0;
addEventListener('popstate', () => {
  // ausgelöst durch unser eigenes history.back() beim Schließen → nur neu offene Blätter wieder absichern
  if (ignorePop > 0) { ignorePop--; if (sheets.length && !(history.state && history.state.sheet)) history.pushState({ sheet: 1 }, ''); return; }
  if (sheets.length && !topSheet().lock) { while (sheets.length > 1) closeSheet(true); closeSheet(true); } else if (sheets.length) history.pushState({ sheet: 1 }, ''); });
const sheetHead = (title, right, act) => '<div class="sh-h"><button data-act="close">Abbrechen</button><h3>' + esc(title) + '</h3>' + (right ? '<button class="go" data-act="' + act + '">' + esc(right) + '</button>' : '<span style="min-width:72px"></span>') + '</div>';

/* ---------- Bilder ---------- */
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
async function fileToCanvas(file, max) {
  const url = URL.createObjectURL(file);
  try { const img = await loadImg(url); return drawScaled(img, img.naturalWidth, img.naturalHeight, max); }
  finally { URL.revokeObjectURL(url); }
}
function drawScaled(src, w, h, max) {
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}
/** quadratisches Vorschaubild (~10–20 KB), passt problemlos in ein Firestore-Dokument */
function thumbFrom(canvas, size = 240) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const s = Math.min(canvas.width, canvas.height);
  c.getContext('2d').drawImage(canvas, (canvas.width - s) / 2, (canvas.height - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.72);
}
function pickFile(capture) {
  return new Promise((res) => {
    const inp = capture ? $('#fileCam') : $('#fileGal');
    inp.value = '';
    inp.onchange = () => res(inp.files && inp.files[0] ? inp.files[0] : null);
    inp.click();
  });
}

/* ---------- Kamera (live) ---------- */
let camStream = null;
function stopCam() { if (camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; } }
async function startCam(video) {
  stopCam();
  camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  video.srcObject = camStream;
  await video.play().catch(() => {});
  const track = camStream.getVideoTracks()[0];
  try { const caps = track.getCapabilities && track.getCapabilities(); if (caps && caps.focusMode && caps.focusMode.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) {}
  return track;
}
function grabFrame(video, max = 1280) { return drawScaled(video, video.videoWidth, video.videoHeight, max); }

let detector = null;
async function getDetector() {
  if (detector) return detector;
  const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
  if ('BarcodeDetector' in window) {
    try { const f = await BarcodeDetector.getSupportedFormats(); if (f.includes('ean_13')) return (detector = new BarcodeDetector({ formats })); } catch (e) {}
  }
  await loadScript('vendor/barcode-polyfill.js');
  try { window.BarcodeDetectionAPI.prepareZXingModule({ overrides: { locateFile: (p, pre) => (p.endsWith('.wasm') ? new URL('vendor/' + p, location.href).href : pre + p) } }); } catch (e) {}
  detector = new window.BarcodeDetector({ formats });
  return detector;
}
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Skript ' + src)); document.head.append(s); }); }

/** Hinzufügen: Live-Barcode-Scan mit Alternativen */
function addFlow() {
  if (!house()) return toast('Lege zuerst einen Haushalt an.');
  const sh = openSheet(sheetHead('Produkt hinzufügen') + '<div class="sh-b">' +
    '<div class="cam" id="cam"><video id="vid" playsinline muted></video><div class="frame"></div><div class="msg" id="camMsg">Barcode in den Rahmen halten</div></div>' +
    '<div class="menu" style="margin-top:14px">' +
    '<button class="btn" data-act="aiphoto">' + ic('spark') + '<span>Mit KI erkennen<small>Für Obst, Gemüse & Produkte ohne Barcode</small></span></button>' +
    '<button class="btn" data-act="manual">' + ic('pen') + '<span>Selbst eintragen</span></button>' +
    '</div></div>', { full: true, name: 'add', onClose: () => { scanning = false; stopCam(); } });
  runScanner(sh);
}
let scanning = false;
async function runScanner(sh) {
  const video = $('#vid', sh), msg = $('#camMsg', sh);
  try { await startCam(video); }
  catch (e) {
    console.warn(e);
    const cam = $('#cam', sh); cam.className = 'cam off';
    cam.innerHTML = '<div><div style="font-size:34px;margin-bottom:8px">📷</div>Kamera nicht verfügbar.<br>Erlaube den Kamerazugriff oder nutze die Knöpfe unten.<div class="btns"><button class="btn sec sm" style="margin:0 auto" data-act="scanphoto">Barcode-Foto aufnehmen</button></div></div>';
    return;
  }
  let det;
  try { det = await getDetector(); } catch (e) { msg.textContent = 'Barcode-Scanner konnte nicht geladen werden'; return; }
  scanning = true;
  let last = '', hits = 0;
  const loop = async () => {
    if (!scanning || !topSheet() || topSheet().sh !== sh) return;
    if (video.readyState >= 2) {
      try {
        const r = await det.detect(video);
        const code = r && r[0] && r[0].rawValue;
        if (code && /^\d{8,14}$/.test(code)) {
          hits = code === last ? hits + 1 : 1; last = code;
          if (hits >= 2 || code.length === 13) { scanning = false; vibrate(30); msg.textContent = 'Erkannt: ' + code; onBarcode(code, grabFrame(video, 640)); return; }
        }
      } catch (e) {}
    }
    setTimeout(loop, 120);
  };
  loop();
}
async function scanBarcodeFromPhoto() {
  const f = await pickFile(true); if (!f) return;
  const c = await fileToCanvas(f, 1600);
  try {
    const det = await getDetector();
    const r = await det.detect(c);
    const code = r && r[0] && r[0].rawValue;
    if (code) return onBarcode(code, c);
  } catch (e) { console.warn(e); }
  toast('Kein Barcode erkannt – probier es näher oder trag es selbst ein.');
}

/* ---------- Barcode → Produktdaten ---------- */
async function lookupBarcode(code) {
  // 1) Haushalts-Gedächtnis (eigene Korrekturen, auch offline)
  try { const d = await getDoc(doc(db, 'households', S.cur, 'products', code)); if (d.exists()) return Object.assign({ src: 'mem' }, d.data()); } catch (e) {}
  // 2) Open Food Facts
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 7000);
    const r = await fetch('https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) + '.json?lc=de&fields=product_name,product_name_de,generic_name,generic_name_de,brands,quantity,categories,categories_tags,image_front_small_url,image_small_url', { signal: ctl.signal });
    clearTimeout(t);
    if (r.ok) { const j = await r.json(); if (j && j.status === 1 && j.product) { const p = L.fromOFF(j.product); if (p && p.name) return Object.assign({ src: 'off' }, p); } }
  } catch (e) { console.warn('OFF', e); return { src: 'offline' }; }
  return { src: 'none' };
}
async function onBarcode(code, frame) {
  const sh = topSheet() && topSheet().sh;
  const body = sh && $('.sh-b', sh);
  if (body) body.insertAdjacentHTML('beforeend', '<div class="busy" id="lk"><div class="spin"></div>Produkt wird gesucht …</div>');
  const p = await lookupBarcode(code);
  stopCam();
  const draft = { barcode: code, qty: 1, fill: 100 };
  let note = null;
  if (p.src === 'mem') {
    Object.assign(draft, { name: p.name, brand: p.brand, cat: p.cat, loc: p.loc, openDays: p.openDays, img: p.img });
    draft.expiry = L.iso(L.addDays(new Date(), p.days || L.cat(p.cat).days)); draft.est = true;
    note = { cls: '', t: '<b>Schon mal gekauft.</b> Haltbarkeit geschätzt: ca. ' + L.durLabel(p.days || L.cat(p.cat).days) + '. Am besten MHD vom Aufdruck übernehmen.' };
  } else if (p.src === 'off') {
    const e = p.est || L.catDefaults('other');
    Object.assign(draft, { name: p.name, brand: p.brand, cat: e.cat, loc: e.loc, openDays: e.open, img: p.img || (frame ? thumbFrom(frame) : '') });
    draft.expiry = L.iso(L.addDays(new Date(), e.days)); draft.est = true;
    draft.size = p.qty;
    note = { cls: '', t: '<b>Gefunden bei Open Food Facts.</b> ' + esc(e.why) + ': ca. ' + esc(L.durLabel(e.days)) + ' haltbar, geöffnet ca. ' + esc(L.durLabel(e.open)) + '.' };
  } else {
    if (frame) draft.img = thumbFrom(frame);
    note = { cls: 'err', t: p.src === 'offline' ? 'Offline – Produktdaten konnten nicht geladen werden. Trag den Namen ein, beim nächsten Mal kennt die App ihn.' : 'Barcode ' + esc(code) + ' ist unbekannt. Trag den Namen ein oder nutze die KI – beim nächsten Mal kennt die App das Produkt.' };
  }
  while (sheets.length) closeSheet(true);
  editor(draft, { isNew: true, note });
}

/* ---------- Editor ---------- */
let D = null, DO = null;
function editor(draft, opts = {}) {
  D = Object.assign({ name: '', cat: 'other', loc: 'fridge', expiry: L.iso(L.addDays(new Date(), 7)), qty: 1, fill: 100, openDays: null }, draft);
  if (D.openDays == null) D.openDays = L.cat(D.cat).open;
  DO = opts;
  openSheet(sheetHead(opts.isNew ? 'Neues Produkt' : 'Produkt', 'Sichern', 'save') + '<div class="sh-b" id="edB"></div>', { full: true, name: 'editor', onClose: () => { D = null; } });
  drawEditor();
  if (opts.isNew && !D.name) setTimeout(() => { const n = $('#edName'); if (n) n.focus(); }, 350);
}
function drawEditor() {
  const b = $('#edB'); if (!b || !D) return;
  const st = L.status(D);
  let h = '';
  if (DO.note) h += '<div class="hint ' + (DO.note.cls || '') + '" style="margin-top:0">' + DO.note.t + '</div>';
  h += '<div class="photo" style="margin-top:14px">' + thumb(D) + '<div class="grow"><button class="btn sec sm" data-act="edphoto">' + ic('cam') + (D.img ? 'Foto ändern' : 'Foto aufnehmen') + '</button>' +
    (DO.isNew ? '<button class="btn sec sm" data-act="edai">' + ic('spark') + 'Mit KI ausfüllen</button>' : '') + '</div></div>';
  h += '<label class="f" for="edName">Name</label><input class="in" id="edName" value="' + esc(D.name) + '" placeholder="z. B. Vollmilch, Gouda, Bananen" autocomplete="off" enterkeyhint="done">';
  if (D.brand || D.barcode) h += '<div class="muted" style="font-size:13px;margin-top:6px">' + esc([D.brand, D.size, D.barcode ? 'Barcode ' + D.barcode : ''].filter(Boolean).join(' · ')) + '</div>';
  h += '<label class="f">Ort</label><div class="seg" role="group">' + L.LOCS.map((l) => '<button class="' + (D.loc === l.id ? 'on' : '') + '" data-loc="' + l.id + '">' + l.e + ' ' + esc(l.id === 'pantry' ? 'Schrank' : l.name) + '</button>').join('') + '</div>';
  h += '<label class="f" for="edExp">Mindestens haltbar bis' + (D.est ? ' <span class="st w" style="margin-left:6px">geschätzt</span>' : '') + '</label>' +
    '<div class="row"><input class="in" type="date" id="edExp" value="' + esc(D.expiry || '') + '"><button class="btn sec sm" data-act="ocr" style="min-height:48px">' + ic('cam') + 'Aufdruck</button></div>' +
    '<div class="quick">' + [['+3 T', 3], ['+1 Woche', 7], ['+2 Wochen', 14], ['+1 Monat', 30], ['+3 Monate', 91], ['+1 Jahr', 365]].map(([n, d]) => '<button data-plus="' + d + '">' + n + '</button>').join('') + '</div>';
  h += '<div class="row" style="margin-top:18px;align-items:flex-end"><div style="flex:1"><label class="f" style="margin-top:0">Anzahl</label><div class="step"><button data-qty="-1" aria-label="weniger">−</button><b id="edQty">' + D.qty + '</b><button data-qty="1" aria-label="mehr">+</button></div></div>' +
    '<div style="flex:1"><label class="f" for="edOpen" style="margin-top:0">Nach Öffnen haltbar</label><div class="row"><input class="in" id="edOpen" inputmode="numeric" value="' + esc(D.openDays ?? '') + '" style="text-align:right"><span class="muted">Tage</span></div></div></div>';
  h += '<label class="f">Kategorie</label><div class="chips wrap">' + L.CATS.map((c) => '<button class="chip' + (D.cat === c.id ? ' on' : '') + '" data-cat="' + c.id + '"><i>' + c.e + '</i>' + esc(c.name) + '</button>').join('') + '</div>';
  if (!DO.isNew) {
    h += '<label class="f">Füllstand</label><div class="seg">' + [100, 75, 50, 25].map((p) => '<button class="' + ((D.fill ?? 100) === p ? 'on' : '') + '" data-edfill="' + p + '">' + p + ' %</button>').join('') + '</div>';
    h += '<label class="f" for="edOpened">Geöffnet am</label><div class="row"><input class="in" type="date" id="edOpened" value="' + esc(D.openedAt || '') + '">' + (D.openedAt ? '<button class="btn sec sm" data-act="unopen" style="min-height:48px">Zu</button>' : '<button class="btn sec sm" data-act="openNow" style="min-height:48px">Heute</button>') + '</div>';
    if (D.expiry) h += '<div class="hint">' + (st.level === 'bad' ? '⚠️ ' : '') + (st.byOpen ? 'Seit dem Öffnen' : 'Laut MHD') + ' noch <b>' + esc(L.daysLabel(st.days)) + '</b>' + (st.days < 0 ? '. Prüfe Aussehen und Geruch – viele Produkte sind auch nach dem MHD noch gut.' : '.') + '</div>';
    const by = house() && D.by && (house().memberNames || {})[D.by];
    if (by) h += '<p class="muted" style="font-size:13px">Eingetragen von ' + esc(by) + (D.at ? ' am ' + esc(fDate(L.iso(new Date(D.at)))) : '') + '</p>';
    h += '<div class="btns" style="margin-top:20px"><button class="btn danger" data-act="eddelete">' + ic('trash') + 'Löschen</button><button class="btn sec" data-act="edused">' + ic('check') + 'Aufgebraucht</button></div>';
  }
  h += '<div class="btns" style="margin-top:22px"><button class="btn" data-act="save">' + (DO.isNew ? 'Zum Vorrat hinzufügen' : 'Speichern') + '</button></div>';
  b.innerHTML = h;
}
function readEditor() {
  if (!D) return;
  const n = $('#edName'); if (n) D.name = n.value.trim();
  const e = $('#edExp'); if (e && e.value !== D.expiry) { D.expiry = e.value; D.est = false; }
  const o = $('#edOpen'); if (o) { const v = parseInt(o.value, 10); D.openDays = isNaN(v) ? null : Math.max(0, v); }
  const od = $('#edOpened'); if (od) D.openedAt = od.value || null;
}
function saveEditor() {
  readEditor();
  if (!D.name) { toast('Bitte einen Namen eingeben.'); $('#edName') && $('#edName').focus(); return; }
  if (!D.expiry) { toast('Bitte ein Datum eingeben.'); return; }
  const id = D.id || rid(20);
  const data = {
    name: D.name, brand: D.brand || null, barcode: D.barcode || null, size: D.size || null, cat: D.cat, loc: D.loc, expiry: D.expiry, est: !!D.est,
    openDays: D.openDays, openedAt: D.openedAt || null, fill: D.fill ?? 100, qty: D.qty || 1, img: D.img || null,
    by: D.by || S.uid, at: D.at || Date.now(),
  };
  if (data.openedAt && data.fill === 100 && !DO.isNew) data.fill = 75;
  saveItem(id, data);
  // Gedächtnis: Barcode → eigene Angaben
  if (D.barcode) {
    const days = Math.max(1, L.daysBetween(new Date(D.at || Date.now()), L.parseIso(D.expiry)));
    setDoc(doc(db, 'households', S.cur, 'products', D.barcode), { name: data.name, brand: data.brand, cat: data.cat, loc: data.loc, openDays: data.openDays, days, img: data.img && data.img.length < 60000 ? data.img : null, upd: Date.now() }).catch(() => {});
  }
  const isNew = DO.isNew;
  closeSheet();
  toast(isNew ? '„' + data.name + '“ hinzugefügt' : 'Gespeichert');
}

/* ---------- MHD vom Aufdruck (Tesseract, lokal) ---------- */
let tessWorker = null, tessLoading = null;
async function getWorker() {
  if (tessWorker) return tessWorker;
  if (tessLoading) return tessLoading;
  tessLoading = (async () => {
    if (!window.Tesseract) await loadScript('tess/tesseract.min.js');
    const abs = (p) => new URL(p, location.href).href;
    const boot = 'const _f=self.fetch.bind(self);const LANG=' + JSON.stringify(abs('tess/deu-traineddata-gz.b64.txt')) + ';' +
      'self.fetch=async function(u,o){if(String(u).indexOf(".traineddata")>=0){const r=await _f(LANG);if(!r.ok)return r;const t=(await r.text()).trim();const b=atob(t);const a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return new Response(a,{status:200});}return _f(u,o)};' +
      'importScripts(' + JSON.stringify(abs('tess/worker.min.js')) + ');';
    const wurl = URL.createObjectURL(new Blob([boot], { type: 'text/javascript' }));
    const base = { workerPath: wurl, workerBlobURL: false, corePath: abs('tess/'), langPath: abs('tess'), gzip: true };
    let w;
    try { w = await Tesseract.createWorker('deu', 1, base); }
    catch (e) { w = await Tesseract.createWorker('deu', 1, Object.assign({}, base, { cacheMethod: 'none' })); }
    await w.setParameters({ tessedit_pageseg_mode: '11' });
    tessWorker = w; return w;
  })();
  try { return await tessLoading; } catch (e) { tessLoading = null; throw e; }
}
function prepOcr(c) {
  const g = c.getContext('2d'); const id = g.getImageData(0, 0, c.width, c.height); const d = id.data;
  let lo = 255, hi = 0; const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) { const v = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = v; hist[v]++; }
  const tot = c.width * c.height; let acc = 0;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > tot * 0.01) { lo = i; break; } }
  acc = 0; for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > tot * 0.01) { hi = i; break; } }
  const rg = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) { let v = ((d[i] - lo) * 255) / rg; v = v < 0 ? 0 : v > 255 ? 255 : v; d[i] = d[i + 1] = d[i + 2] = v; }
  g.putImageData(id, 0, 0); return c;
}
/** Foto-Aufnahme im Live-Bild (Auslöser) – Fallback: System-Kamera */
function capturePhoto(title, hint) {
  return new Promise((res) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; res(v); };
    const sh = openSheet(sheetHead(title) + '<div class="sh-b"><div class="cam" id="cam2"><video id="vid2" playsinline muted></video><div class="msg">' + esc(hint) + '</div></div>' +
      '<div class="btns"><button class="btn" data-act="shoot">' + ic('cam') + 'Auslösen</button></div><div class="btns"><button class="btn sec sm" style="flex:1" data-act="shootgal">' + ic('img') + 'Aus Galerie</button></div></div>',
      { full: true, name: 'capture', onClose: () => { stopCam(); finish(null); } });
    const video = $('#vid2', sh);
    sh._shoot = () => { if (!video.videoWidth) return; const c = grabFrame(video, 1600); vibrate(20); finish(c); closeSheet(); };
    sh._gal = async () => { const f = await pickFile(false); if (!f) return; const c = await fileToCanvas(f, 1600); finish(c); closeSheet(); };
    startCam(video).catch(async () => {
      // keine Live-Kamera → Systemkamera
      done = true; closeSheet();
      const f = await pickFile(true);
      res(f ? await fileToCanvas(f, 1600) : null);
    });
  });
}
async function ocrExpiry() {
  readEditor();
  const c = await capturePhoto('MHD fotografieren', 'Das aufgedruckte Datum groß ins Bild holen');
  if (!c) return;
  const b = $('#edB');
  b && b.insertAdjacentHTML('afterbegin', '<div class="busy" id="ocrBusy"><div class="spin"></div>Datum wird gelesen …</div>');
  try {
    const w = await getWorker();
    const { data } = await w.recognize(prepOcr(c));
    const d = L.findDate(data.text);
    if (d) { D.expiry = d; D.est = false; drawEditor(); toast('MHD erkannt: ' + fDate(d)); }
    else { $('#ocrBusy') && $('#ocrBusy').remove(); toast('Kein Datum erkannt – näher ran oder per Hand eintragen.'); }
  } catch (e) { console.error(e); $('#ocrBusy') && $('#ocrBusy').remove(); toast('Texterkennung konnte nicht starten.'); }
}

/* ---------- KI-Erkennung (Gemini über Firebase AI Logic, Gratis-Kontingent) ---------- */
let aiModel = null;
const AI_MODELS = CFG.aiModels || ['gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'];
async function getModel(idx = 0) {
  const m = await import('./vendor/fb-ai.js');
  if (!getModel.appCheck && CFG.recaptchaKey) {
    try { m.initializeAppCheck(app, { provider: new m.ReCaptchaEnterpriseProvider(CFG.recaptchaKey), isTokenAutoRefreshEnabled: true }); } catch (e) { console.warn(e); }
    getModel.appCheck = true;
  }
  const ai = m.getAI(app, { backend: new m.GoogleAIBackend() });
  const S_ = m.Schema;
  const schema = S_.object({
    properties: {
      name: S_.string({ description: 'Kurzer deutscher Produktname, z. B. "Bananen", "Vollmilch 3,5 %", "Gouda jung"' }),
      brand: S_.string({ description: 'Marke, falls erkennbar, sonst leer' }),
      category: S_.enumString({ enum: L.CATS.map((c) => c.id) }),
      location: S_.enumString({ enum: ['fridge', 'pantry', 'freezer'] }),
      shelfLifeDays: S_.integer({ description: 'Typische Haltbarkeit ab heute in Tagen bei richtiger Lagerung (ungeöffnet)' }),
      openedDays: S_.integer({ description: 'Typische Haltbarkeit nach dem Öffnen in Tagen' }),
      printedDate: S_.string({ description: 'Falls ein MHD/Verbrauchsdatum im Bild lesbar ist: als JJJJ-MM-TT, sonst leer' }),
      count: S_.integer({ description: 'Anzahl gleicher Stücke/Packungen im Bild' }),
      isFood: S_.boolean(),
    },
    optionalProperties: ['brand', 'printedDate', 'count'],
  });
  return m.getGenerativeModel(ai, { model: AI_MODELS[idx], generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2 } });
}
async function aiRecognize(canvas) {
  const b64 = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
  const prompt = 'Du hilfst in einer Vorrats-App in Deutschland. Erkenne das Lebensmittel auf dem Foto. Heute ist ' + todayIso() + '. ' +
    'Schätze realistisch, wie lange es typischerweise hält (bei Frischware: ab heute). Wenn ein MHD aufgedruckt und lesbar ist, gib es als printedDate an. Antworte nur mit JSON.';
  let lastErr;
  for (let i = 0; i < AI_MODELS.length; i++) {
    try {
      const model = await getModel(i);
      if (window.Zentrale) Zentrale.ki();
      const r = await model.generateContent([prompt, { inlineData: { mimeType: 'image/jpeg', data: b64 } }]);
      return JSON.parse(r.response.text());
    } catch (e) {
      lastErr = e; const msg = String(e && (e.message || e));
      console.warn('KI-Modell', AI_MODELS[i], msg);
      // Modell unbekannt oder dessen Gratis-Kontingent leer → nächstes Modell probieren
      if (/\b404\b|not found|is not supported|unknown model|\b429\b|RESOURCE_EXHAUSTED|quota/i.test(msg)) continue;
      throw e;
    }
  }
  throw lastErr;
}
function aiErrorText(e) {
  const m = String(e && (e.message || e.code || e));
  let t;
  if (/\b429\b|RESOURCE_EXHAUSTED|quota/i.test(m)) t = 'Das kostenlose KI-Kontingent ist gerade aufgebraucht. Später nochmal probieren – Barcode und MHD-Scan funktionieren weiter.';
  else if (/app.?check|attest|recaptcha/i.test(m)) t = 'Der KI-Schutz (App Check) hat die Anfrage abgelehnt.';
  else if (/\b40[13]\b|PERMISSION_DENIED|api.?key|not.?enabled|has not been used|disabled|SERVICE_DISABLED/i.test(m)) t = 'Die KI ist im Firebase-Projekt noch nicht freigeschaltet.';
  else if (!navigator.onLine) t = 'Für die KI-Erkennung brauchst du Internet.';
  else t = 'Die KI konnte das Foto gerade nicht auswerten.';
  return esc(t) + '<br><small style="opacity:.7;word-break:break-word">Details: ' + esc(m.slice(0, 300)) + '</small>';
}
async function aiFlow(fromEditor) {
  if (fromEditor) readEditor();
  if (!navigator.onLine) return toast('Für die KI-Erkennung brauchst du Internet.');
  let c;
  if (!fromEditor) { while (sheets.length) closeSheet(true); }
  c = await capturePhoto('Mit KI erkennen', 'Produkt gut sichtbar ins Bild halten');
  if (!c) return;
  const draft = fromEditor ? D : { qty: 1, fill: 100 };
  draft.img = thumbFrom(c);
  if (!fromEditor) editor(draft, { isNew: true, note: { cls: 'ai', t: '<span class="row"><span class="spin"></span><b>KI erkennt das Produkt …</b></span>' } });
  else { DO.note = { cls: 'ai', t: '<span class="row"><span class="spin"></span><b>KI erkennt das Produkt …</b></span>' }; drawEditor(); }
  try {
    const r = await aiRecognize(drawScaled(c, c.width, c.height, 768));
    if (!D) return;
    if (r.isFood === false) { DO.note = { cls: 'err', t: 'Das sieht nicht nach einem Lebensmittel aus. Trag es gern selbst ein.' }; drawEditor(); return; }
    const cat = L.CATS.some((x) => x.id === r.category) ? r.category : 'other';
    D.name = r.name || D.name; D.brand = r.brand || D.brand; D.cat = cat; D.loc = r.location || L.cat(cat).loc;
    if (r.count > 1 && r.count < 50) D.qty = r.count;
    D.openDays = r.openedDays > 0 ? r.openedDays : L.cat(cat).open;
    const pd = r.printedDate && /^\d{4}-\d{2}-\d{2}$/.test(r.printedDate) ? r.printedDate : null;
    if (pd && L.daysBetween(new Date(), L.parseIso(pd)) > -60) { D.expiry = pd; D.est = false; }
    else if (r.shelfLifeDays > 0) { D.expiry = L.iso(L.addDays(new Date(), Math.min(3650, r.shelfLifeDays))); D.est = true; }
    DO.note = { cls: 'ai', t: '✨ <b>Erkannt: ' + esc(D.name) + '.</b> ' + (pd ? 'MHD vom Foto gelesen.' : 'Hält ca. ' + esc(L.durLabel(r.shelfLifeDays)) + ', geöffnet ca. ' + esc(L.durLabel(D.openDays)) + '.') + ' Bitte kurz prüfen.' };
    drawEditor();
  } catch (e) {
    console.error('KI', e);
    if (!D) return;
    DO.note = { cls: 'err', t: aiErrorText(e) }; drawEditor();
  }
}

/* ---------- Alte Daten (Collection „pantry“ der ersten Version) ---------- */
const OLD_LOC = { 'Kühlschrank': 'fridge', 'Schrank': 'pantry', 'Gefrierfach': 'freezer' };
let oldCache = null;
async function checkOldData() {
  if (LS.get('migrated', false)) return 0;
  try { const s = await getDocs(collection(db, 'pantry')); oldCache = s.docs; return s.size; } catch (e) { return 0; }
}
async function migrate() {
  if (!oldCache) { try { oldCache = (await getDocs(collection(db, 'pantry'))).docs; } catch (e) { return toast('Alte Daten nicht erreichbar – bist du online?'); } }
  if (!oldCache.length) { LS.set('migrated', true); render(); return toast('Keine alten Daten gefunden.'); }
  toast('Übernehme ' + oldCache.length + ' Produkte …');
  const byHouse = {};
  for (const d of oldCache) { const x = d.data(); const hn = x.household || 'Mein Zuhause'; (byHouse[hn] = byHouse[hn] || []).push(x); }
  let n = 0;
  for (const hn of Object.keys(byHouse)) {
    let hid = Object.values(S.houses).find((h) => h.name === hn)?.id;
    if (!hid) hid = await createHouse(hn, true);
    let b = writeBatch(db), k = 0;
    for (const x of byHouse[hn]) {
      let img = null;
      if (x.image && String(x.image).startsWith('data:')) { try { const i = await loadImg(x.image); img = thumbFrom(drawScaled(i, i.naturalWidth, i.naturalHeight, 480)); } catch (e) {} }
      const est = L.estimate(x.name) || L.catDefaults(OLD_LOC[x.location] === 'freezer' ? 'frozen' : 'other');
      const at = x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : Date.now();
      b.set(doc(db, 'households', hid, 'items', rid(20)), {
        name: x.name || 'Produkt', brand: null, barcode: null, size: null, cat: est.cat, loc: OLD_LOC[x.location] || est.loc, expiry: x.expiry || todayIso(), est: false,
        openDays: est.open, openedAt: x.openedAt || null, fill: x.fill || 100, qty: 1, img, by: S.uid, at, upd: Date.now(),
      });
      n++; if (++k % 200 === 0) { await b.commit(); b = writeBatch(db); }
    }
    await b.commit();
  }
  LS.set('migrated', true);
  render();
  toast(n + ' Produkte übernommen 🎉');
}

/* ---------- Kleine Dialoge ---------- */
function prompt2(title, label, value, cb, okText) {
  openSheet('<div class="grab"></div><div class="sh-b"><h3 style="margin:6px 0 12px;font-size:20px">' + esc(title) + '</h3><label class="f" for="p2">' + esc(label) + '</label><input class="in" id="p2" value="' + esc(value || '') + '"><div class="btns"><button class="btn" data-act="p2ok">' + esc(okText || 'Speichern') + '</button></div></div>', { name: 'p2' });
  topSheet().cb = cb;
  setTimeout(() => { const i = $('#p2'); if (i) { i.focus(); i.select(); } }, 300);
}
function confirm2(title, text, okText, cb) {
  openSheet('<div class="grab"></div><div class="sh-b"><h3 style="margin:6px 0 8px;font-size:20px">' + esc(title) + '</h3><p class="muted" style="margin:0">' + esc(text) + '</p><div class="btns"><button class="btn sec" data-act="close">Abbrechen</button><button class="btn" style="background:var(--neg);color:#fff" data-act="c2ok">' + esc(okText) + '</button></div></div>', { name: 'c2' });
  topSheet().cb = cb;
}
function housesSheet() {
  openSheet('<div class="grab"></div><div class="sh-b"><h3 style="margin:6px 0 14px;font-size:20px">Haushalt wählen</h3><div class="menu">' +
    Object.values(S.houses).sort((a, b) => (a.created || 0) - (b.created || 0)).map((h) => '<button class="btn' + (h.id === S.cur ? ' on' : '') + '" data-pick="' + esc(h.id) + '"><span style="font-size:24px">🏠</span><span>' + esc(h.name) + '<small>' + esc(Object.values(h.memberNames || {}).join(', ')) + '</small></span></button>').join('') +
    '<button class="btn" data-act="newhouse"><span style="font-size:24px">＋</span><span>Neuer Haushalt<small>z. B. Wohnung der Freundin, Büro, Ferienhaus</small></span></button></div></div>', { name: 'houses' });
}
function sortSheet() {
  openSheet('<div class="grab"></div><div class="sh-b"><h3 style="margin:6px 0 14px;font-size:20px">Sortieren</h3><div class="menu">' +
    SORTS.map(([id, n]) => '<button class="btn' + (S.sort === id ? ' on' : '') + '" data-sort="' + id + '"><span>' + esc(n) + '</span></button>').join('') + '</div></div>', { name: 'sort' });
}
async function inviteSheet() {
  const h = house(); if (!h) return;
  const link = inviteLink(h);
  openSheet('<div class="grab"></div><div class="sh-b"><h3 style="margin:6px 0 8px;font-size:20px">In „' + esc(h.name) + '“ einladen</h3><p class="muted" style="margin:0 0 12px">Wer den Link öffnet, sieht und bearbeitet dieselben Vorräte. Funktioniert auf Android und iPhone.</p>' +
    '<div class="code">' + esc(link) + '</div><div class="btns"><button class="btn" data-act="share">' + ic('link') + 'Link teilen</button></div>' +
    '<button class="btn ghost sm" style="width:100%;margin-top:6px" data-act="newkey">Alten Link ungültig machen</button></div>', { name: 'invite' });
}
function aiInfo() {
  openSheet(sheetHead('KI-Erkennung') + '<div class="sh-b help">' +
    '<p>Die Foto-Erkennung nutzt <b>Gemini Flash-Lite</b> über dein Firebase-Projekt – im kostenlosen Kontingent (ca. 500 Fotos pro Tag). Es entstehen keine Kosten: Ist das Tageslimit erreicht, gibt es nur einen Hinweis.</p>' +
    '<p>Status: ' + (CFG.recaptchaKey ? '<span class="st ok">Schlüssel hinterlegt</span>' : '<span class="st w">noch nicht eingerichtet</span>') + '</p>' +
    '<p class="muted">Die Fotos werden dafür an Google geschickt und können im Gratis-Tarif zur Verbesserung der Dienste genutzt werden. Barcode-Scan und MHD-Erkennung funktionieren ganz ohne KI.</p></div>', { full: true, name: 'ai' });
}

/* ---------- Updates ---------- */
let UPD = null;
async function checkUpdate(manual) {
  try { const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); const j = await r.json(); UPD = j.v && j.v !== APP_VERSION ? j.v : null; }
  catch (e) { if (manual) toast('Keine Verbindung.'); return; }
  if (UPD) showUpd(); else if (manual) toast('Du hast die neueste Version (' + APP_VERSION + ').');
}
async function doUpdate() {
  const btn = $('#updBar button'); if (btn) { btn.disabled = true; btn.textContent = 'Lädt …'; }
  try {
    // GitHub Pages lässt Dateien 10 Min. im Browser-Cache – daher alles ausdrücklich neu vom Server holen
    const files = ['./', 'index.html', 'app.js', 'lib.js', 'app.css', 'config.js', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
    await Promise.all(files.map((f) => fetch(f, { cache: 'reload' }).catch(() => {})));
    const ks = await caches.keys(); await Promise.all(ks.filter((k) => k.startsWith('fp-')).map((k) => caches.delete(k)));
    const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update();
  } catch (e) {}
  location.reload();
}
function showUpd() {
  if ($('#updBar')) return;
  const b = document.createElement('div'); b.id = 'updBar';
  b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);width:calc(100% - 24px);max-width:520px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:60;display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:var(--s1);color:var(--ink);border:1px solid var(--s3);box-shadow:var(--shadow);font-weight:600;font-size:14px';
  b.innerHTML = '<span style="flex:1">Update verfügbar (' + esc(UPD) + ')</span><button class="btn sm">Jetzt laden</button>';
  b.querySelector('button').onclick = doUpdate;
  document.body.append(b);
}

/* ---------- Ereignisse ---------- */
document.addEventListener('click', async (e) => {
  if (suppressClick) { e.preventDefault(); return; }
  const t = e.target.closest('button, [data-open]'); if (!t) return;
  const ds = t.dataset;
  if (ds.tab) { S.tab = ds.tab; window.scrollTo(0, 0); render(); return; }
  if (ds.filter) { S.filter = S.filter === ds.filter && ds.filter !== 'all' ? 'all' : ds.filter; render(); return; }
  if (ds.fill && ds.id) { e.stopPropagation(); setFill(ds.id, +ds.fill); return; }
  if (ds.open && !t.closest('button')) { const it = S.items[ds.open]; if (it) editor(JSON.parse(JSON.stringify(it)), { isNew: false }); return; }
  if (ds.theme) { S.theme = ds.theme; LS.set('theme', S.theme); applyTheme(); render(); return; }
  if (ds.sort) { S.sort = ds.sort; LS.set('sort', S.sort); closeSheet(); render(); return; }
  if (ds.pick) { selectHouse(ds.pick); closeSheet(); return; }
  if (ds.house) { if (ds.house !== S.cur) { selectHouse(ds.house); toast('Gewechselt zu „' + S.houses[ds.house].name + '“'); } return; }
  if (ds.loc && D) { readEditor(); D.loc = ds.loc; drawEditor(); return; }
  if (ds.cat && D) { readEditor(); const prev = L.cat(D.cat); D.cat = ds.cat; if (D.openDays == null || D.openDays === prev.open) D.openDays = L.cat(ds.cat).open; if (DO.isNew && D.loc === prev.loc) D.loc = L.cat(ds.cat).loc; drawEditor(); return; }
  if (ds.plus && D) { readEditor(); D.expiry = L.iso(L.addDays(new Date(), +ds.plus)); D.est = false; drawEditor(); return; }
  if (ds.qty && D) { readEditor(); D.qty = Math.max(1, Math.min(99, (D.qty || 1) + +ds.qty)); $('#edQty').textContent = D.qty; return; }
  if (ds.edfill && D) { readEditor(); D.fill = +ds.edfill; if (D.fill < 100 && !D.openedAt) D.openedAt = todayIso(); if (D.fill === 100) D.openedAt = null; drawEditor(); return; }
  const a = ds.act; if (!a) return;
  const top = topSheet();
  switch (a) {
    case 'close': closeSheet(); break;
    case 'add': addFlow(); break;
    case 'manual': while (sheets.length) closeSheet(true); editor({}, { isNew: true }); break;
    case 'aiphoto': aiFlow(false); break;
    case 'edai': aiFlow(true); break;
    case 'scanphoto': scanBarcodeFromPhoto(); break;
    case 'save': saveEditor(); break;
    case 'ocr': ocrExpiry(); break;
    case 'shoot': top && top.sh._shoot && top.sh._shoot(); break;
    case 'shootgal': top && top.sh._gal && top.sh._gal(); break;
    case 'edphoto': {
      readEditor();
      const c = await capturePhoto('Foto', 'Produkt ins Bild halten');
      if (c && D) { D.img = thumbFrom(c); drawEditor(); }
      break;
    }
    case 'openNow': readEditor(); D.openedAt = todayIso(); if ((D.fill ?? 100) === 100) D.fill = 75; drawEditor(); break;
    case 'unopen': readEditor(); D.openedAt = null; D.fill = 100; drawEditor(); break;
    case 'eddelete': { const id = D.id; const before = JSON.parse(JSON.stringify(S.items[id] || D)); closeSheet(); removeItem(id); toast('Gelöscht', () => saveItem(id, before)); break; }
    case 'edused': { const id = D.id; closeSheet(); consumed(id); break; }
    case 'houses': if (Object.keys(S.houses).length) housesSheet(); break;
    case 'newhouse': while (sheets.length) closeSheet(true); prompt2('Neuer Haushalt', 'Name', '', (v) => createHouse(v || 'Neuer Haushalt'), 'Anlegen'); break;
    case 'renamehouse': prompt2('Haushalt umbenennen', 'Name', house().name, (v) => { if (!v) return; const hid = S.cur; S.houses[hid].name = v; render(); updateDoc(doc(db, 'households', hid), { name: v }).catch(() => toast('Umbenennen fehlgeschlagen.')); }); break;
    case 'rename': prompt2('Dein Name', 'Name', S.name, (v) => setName(v)); break;
    case 'members': { const h = house(); toast(Object.values(h.memberNames || {}).join(', ') || '–'); break; }
    case 'leave': { const h = house(); const last = (h.members || []).length <= 1; confirm2(last ? 'Haushalt löschen?' : 'Haushalt verlassen?', last ? 'Du bist das letzte Mitglied – alle Vorräte in „' + h.name + '“ werden gelöscht.' : 'Du siehst die Vorräte von „' + h.name + '“ dann nicht mehr. Die anderen behalten sie.', last ? 'Löschen' : 'Verlassen', () => leaveHouse(h.id)); break; }
    case 'c2ok': { const cb = top.cb; closeSheet(); cb && cb(); break; }
    case 'p2ok': { const v = ($('#p2').value || '').trim(); const cb = top.cb; closeSheet(); cb && cb(v); break; }
    case 'invite': inviteSheet(); break;
    case 'share': {
      const h = house(); const link = inviteLink(h);
      const text = 'Komm in meinen Haushalt „' + h.name + '“ bei FreshPantry: ' + link;
      if (navigator.share) { try { await navigator.share({ title: 'FreshPantry', text, url: link }); } catch (er) {} }
      else { try { await navigator.clipboard.writeText(link); toast('Link kopiert'); } catch (er) { toast('Bitte den Link oben kopieren.'); } }
      break;
    }
    case 'newkey': { const h = house(); const k = rid(16); h.joinKey = k; updateDoc(doc(db, 'households', h.id), { joinKey: k }).then(() => toast('Neuer Link erstellt – der alte funktioniert nicht mehr.')).catch(() => toast('Nicht geklappt – bist du online?')); closeSheet(); inviteSheet(); break; }
    case 'sort': sortSheet(); break;
    case 'migrate': if (LS.get('migrated', false)) { confirm2('Nochmal übernehmen?', 'Die alten Daten wurden schon übernommen. Nochmal übernehmen erzeugt doppelte Einträge.', 'Trotzdem', () => { LS.set('migrated', false); migrate(); }); } else migrate(); break;
    case 'aiinfo': aiInfo(); break;
    case 'checkupdate': checkUpdate(true); break;
    case 'syncinfo': toast({ on: 'Alles synchronisiert.', wait: 'Verbinde …', off: 'Offline – Änderungen werden später übertragen.', err: 'Verbindung zur Datenbank fehlgeschlagen.' }[S.sync] || ''); break;
    case 'obgo': case 'obmigrate': {
      const nm = ($('#obName').value || '').trim(); const hn = ($('#obHouse').value || '').trim() || 'Mein Zuhause';
      if (!nm) { toast('Wie heißt du?'); $('#obName').focus(); return; }
      setName(nm);
      topSheet().lock = false; closeSheet();
      if (a === 'obmigrate') await migrate(); else await createHouse(hn);
      if (!Object.keys(S.houses).length) await createHouse(hn);
      break;
    }
    case 'nmok': { const v = ($('#nmIn').value || '').trim(); if (!v) return; setName(v); topSheet().lock = false; closeSheet(); break; }
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { S.q = e.target.value; render(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'p2') $('[data-act=p2ok]')?.click();
  if (e.key === 'Enter' && e.target.id === 'nmIn') $('[data-act=nmok]')?.click();
  if (e.key === 'Enter' && e.target.id === 'edName') e.target.blur();
});
function setName(v) {
  S.name = v; LS.set('name', v);
  for (const h of Object.values(S.houses)) if ((h.memberNames || {})[S.uid] !== v) { h.memberNames = Object.assign({}, h.memberNames, { [S.uid]: v }); updateDoc(doc(db, 'households', h.id), { ['memberNames.' + S.uid]: v }).catch(() => {}); }
  render();
}

/* ---------- Start ---------- */
initSwipe();
render();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
setTimeout(() => checkUpdate(false), 2000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkUpdate(false); render(); } });
initFirebase().catch((e) => { console.error(e); setSync('err'); render(); });
window.__fp = { S, L, render, lookupBarcode, onBarcode };
