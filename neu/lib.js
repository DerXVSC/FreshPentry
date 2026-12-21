/* FreshPantry – reine Logik (ohne DOM): Kategorien, Haltbarkeit, Datumserkennung */
(function (root) {
  'use strict';

  /* Kategorien: Standard-Ort, Haltbarkeit ungeöffnet (Tage, grob für frische Ware) und nach dem Öffnen */
  const CATS = [
    { id: 'milk', name: 'Milchprodukte', e: '🥛', loc: 'fridge', days: 10, open: 4 },
    { id: 'cheese', name: 'Käse', e: '🧀', loc: 'fridge', days: 21, open: 10 },
    { id: 'meat', name: 'Fleisch & Wurst', e: '🥩', loc: 'fridge', days: 4, open: 3 },
    { id: 'fish', name: 'Fisch', e: '🐟', loc: 'fridge', days: 2, open: 1 },
    { id: 'eggs', name: 'Eier', e: '🥚', loc: 'fridge', days: 21, open: 21 },
    { id: 'fruit', name: 'Obst', e: '🍎', loc: 'pantry', days: 7, open: 2 },
    { id: 'veg', name: 'Gemüse', e: '🥦', loc: 'fridge', days: 7, open: 3 },
    { id: 'bread', name: 'Brot & Backwaren', e: '🍞', loc: 'pantry', days: 4, open: 4 },
    { id: 'drinks', name: 'Getränke', e: '🧃', loc: 'pantry', days: 180, open: 5 },
    { id: 'dry', name: 'Nudeln, Reis & Co.', e: '🍝', loc: 'pantry', days: 365, open: 180 },
    { id: 'cans', name: 'Konserven', e: '🥫', loc: 'pantry', days: 730, open: 3 },
    { id: 'sauce', name: 'Soßen & Gewürze', e: '🧂', loc: 'pantry', days: 365, open: 60 },
    { id: 'sweets', name: 'Süßes & Snacks', e: '🍫', loc: 'pantry', days: 180, open: 21 },
    { id: 'frozen', name: 'Tiefkühlware', e: '🧊', loc: 'freezer', days: 180, open: 1 },
    { id: 'ready', name: 'Fertiggerichte & Reste', e: '🍲', loc: 'fridge', days: 3, open: 2 },
    { id: 'other', name: 'Sonstiges', e: '📦', loc: 'pantry', days: 14, open: 7 },
  ];
  const LOCS = [
    { id: 'fridge', name: 'Kühlschrank', e: '❄️' },
    { id: 'pantry', name: 'Vorratsschrank', e: '🗄️' },
    { id: 'freezer', name: 'Gefrierfach', e: '🧊' },
  ];
  const cat = (id) => CATS.find((c) => c.id === id) || CATS[CATS.length - 1];
  const loc = (id) => LOCS.find((l) => l.id === id) || LOCS[0];

  /* Feinere Schätzungen für bekannte Produkte (Name/Kategorie-Schlagworte) */
  const RULES = [
    // [Muster, Kategorie, Tage ungeöffnet, Tage offen, Ort?]
    [/h-milch|haltbare milch|haltbarmilch|\buht\b/, 'milk', 90, 4, 'pantry'],
    [/frischmilch|vollmilch|\bmilch\b|fettarme milch|weidemilch/, 'milk', 8, 3],
    [/hafermilch|haferdrink|sojadrink|mandeldrink|oat|pflanzendrink/, 'drinks', 300, 5],
    [/joghurt|jogurt|yoghurt|yogurt|skyr|quark|pudding|dessert/, 'milk', 18, 4],
    [/sahne|schmand|crème fraîche|creme fraiche|saure sahne|schlagsahne|mascarpone/, 'milk', 14, 3],
    [/butter|margarine/, 'milk', 60, 30],
    [/mozzarella|feta|frischkäse|ricotta|burrata|hüttenkäse/, 'cheese', 14, 4],
    [/gouda|emmentaler|cheddar|parmesan|bergkäse|käse|kaese|cheese/, 'cheese', 30, 14],
    [/hackfleisch|hack\b|faschiertes|geflügel|hähnchen|haehnchen|pute|chicken/, 'meat', 2, 1],
    [/schnitzel|steak|rind|schwein|fleisch|meat|bratwurst/, 'meat', 4, 2],
    [/salami|schinken|wurst|aufschnitt|mortadella|leberwurst|cold.?cuts|ham\b/, 'meat', 14, 5],
    [/lachs|thunfisch frisch|fisch|garnele|shrimp|seafood|fish/, 'fish', 3, 1],
    [/\beier?\b|\beggs?\b/, 'eggs', 21, 21],
    [/banane|apfel|äpfel|birne|traube|beere|erdbeer|kiwi|orange|mandarine|zitrone|obst|fruit|mango|ananas|pfirsich/, 'fruit', 7, 2],
    [/salat|spinat|rucola|tomate|gurke|paprika|zucchini|brokkoli|karotte|möhre|moehre|pilz|champignon|gemüse|gemuese|vegetable|kohl|lauch|zwiebel|knoblauch|kartoffel|erbsen|bohnen|spargel|aubergine|kürbis|kuerbis|avocado/, 'veg', 7, 3],
    [/toast|brötchen|broetchen|brot|baguette|croissant|kuchen|bread|bakery|wrap|tortilla/, 'bread', 5, 4],
    [/saft|juice|limo|cola|wasser|water|bier|beer|wein|wine|eistee|smoothie|getränk|getraenk|beverage|drink/, 'drinks', 180, 5],
    [/nudel|pasta|spaghetti|reis|rice|mehl|zucker|haferflocken|müsli|muesli|cereal|linsen|bohnen getrocknet|couscous|quinoa/, 'dry', 365, 180],
    [/\bdose\b|konserve|canned|mais|kidney|kichererbsen|passierte tomaten|tomatenmark/, 'cans', 730, 3],
    [/ketchup|mayo|senf|soße|sosse|sauce|pesto|dressing|essig|öl\b|oel\b|gewürz|gewuerz|salz|pfeffer|brühe|bruehe|honig|marmelade|konfitüre|nutella|aufstrich|spread/, 'sauce', 365, 60],
    [/schokolade|chocolate|chips|keks|cookie|gummi|bonbon|snack|riegel|süß|suess|candy|nüsse|nuesse|nuts/, 'sweets', 180, 21],
    [/tiefkühl|tiefkuehl|tk-|\btk\b|frozen|eis\b|pizza tk|ice cream|speiseeis/, 'frozen', 180, 1],
    [/pizza|lasagne|fertiggericht|suppe|salat to go|sandwich|reste|meal|ready/, 'ready', 4, 2],
  ];

  /* Open-Food-Facts-Kategorie-Tags → Kategorie */
  const OFF_TAGS = [
    [/frozen|surgel/, 'frozen'],
    [/plant-based-milk|plant-milk|non-dairy|plant-based-beverages/, 'drinks'],
    [/uht-milk|long-life-milk/, 'milk'],
    [/cheeses?\b|en:cheese/, 'cheese'],
    [/yogurts|dairies|milks|creams|butters|dairy-desserts|fermented-milk/, 'milk'],
    [/fishes|seafood|smoked-salmon/, 'fish'],
    [/meats|sausages|hams|poultry|charcuterie|prepared-meats/, 'meat'],
    [/eggs/, 'eggs'],
    [/fresh-fruits|fruits\b/, 'fruit'],
    [/fresh-vegetables|vegetables\b|salads/, 'veg'],
    [/breads|pastries|viennoiseries|bakery/, 'bread'],
    [/beverages|drinks|waters|juices|sodas|beers|wines/, 'drinks'],
    [/pastas|rices|cereals|flours|legumes|breakfast-cereals|seeds|sugars/, 'dry'],
    [/canned/, 'cans'],
    [/sauces|condiments|spices|spreads|jams|honeys|oils|vinegars|broths/, 'sauce'],
    [/snacks|chocolates|sweets|confectioneries|biscuits|chips|candies|nuts/, 'sweets'],
    [/meals|pizzas|soups|sandwiches|prepared/, 'ready'],
  ];

  function norm(s) { return String(s || '').toLowerCase(); }

  /** Schätzung aus Name (+ optional OFF-Tags). Liefert {cat, days, open, loc, why} */
  function estimate(name, offTags) {
    const n = norm(name);
    for (const [re, c, d, o, l] of RULES) if (re.test(n)) { const k = cat(c); return { cat: c, days: d, open: o, loc: l || k.loc, why: 'Typisch für ' + k.name }; }
    const tags = (offTags || []).map(norm).join(' ');
    if (tags) for (const [re, c] of OFF_TAGS) if (re.test(tags)) { const k = cat(c); return { cat: c, days: k.days, open: k.open, loc: k.loc, why: 'Typisch für ' + k.name }; }
    return null;
  }
  function catDefaults(c) { const k = cat(c); return { cat: k.id, days: k.days, open: k.open, loc: k.loc, why: 'Typisch für ' + k.name }; }

  /* ---------- Datum ---------- */
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parseIso(s) { const [y, m, d] = String(s || '').split('-').map(Number); return new Date(y || 1970, (m || 1) - 1, d || 1); }
  function addDays(base, n) { const d = new Date(base.getFullYear(), base.getMonth(), base.getDate()); d.setDate(d.getDate() + n); return d; }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function daysBetween(a, b) { return Math.round((startOfDay(b) - startOfDay(a)) / 86400000); }

  /**
   * Findet ein MHD in OCR-Text. Erkennt 31.12.2026, 31.12.26, 31/12/26, 31-12-26, 31.12. , 12.2026, 12/26,
   * „MHD 31.12.26“, „mindestens haltbar bis“, „EXP 2026-12-31“, OCR-Fehler wie O→0.
   * Bevorzugt Daten in der Zukunft (bzw. höchstens 1 Jahr zurück) und solche nach MHD-Stichwörtern.
   */
  function findDate(text, now) {
    now = now || new Date();
    const t = String(text || '')
      .replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, '0')
      .replace(/(?<=\d)[Il|](?=\d)|(?<=[\s.])[Il|](?=\d)/g, '1')
      .replace(/(?<=\d)\s*[,·]\s*(?=\d)/g, '.')
      .replace(/(?<=\d)\s+\.\s*(?=\d)|(?<=\d)\.\s+(?=\d)/g, '.');
    const cands = [];
    const yr = (y) => { y = +y; if (y < 100) y += 2000; return y; };
    const ok = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= now.getFullYear() - 2 && y <= now.getFullYear() + 15;
    const push = (y, m, d, idx, kind) => {
      if (!ok(y, m, d)) return;
      const dt = new Date(y, m - 1, d);
      if (dt.getMonth() !== m - 1) return;
      cands.push({ d: dt, idx, kind });
    };
    let m;
    // ISO 2026-12-31
    const reIso = /\b(20\d{2})[-./](\d{1,2})[-./](\d{1,2})\b/g;
    while ((m = reIso.exec(t))) push(+m[1], +m[2], +m[3], m.index, 3);
    // TT.MM.JJJJ / TT.MM.JJ
    const reDmy = /(?<!\d)(\d{1,2})\s?[./-]\s?(\d{1,2})\s?[./-]\s?(\d{4}|\d{2})(?!\d)/g;
    while ((m = reDmy.exec(t))) push(yr(m[3]), +m[2], +m[1], m.index, 3);
    // MM.JJJJ / MM/JJ  → Monatsende
    const reMy = /(?<![\d./-])(\d{1,2})\s?[./-]\s?(20\d{2}|\d{2})(?![\d./-])/g;
    while ((m = reMy.exec(t))) {
      const mo = +m[1], y = yr(m[2]);
      if (mo >= 1 && mo <= 12 && (m[2].length === 4 || y >= now.getFullYear())) push(y, mo, new Date(y, mo, 0).getDate(), m.index, 2);
    }
    // TT.MM. ohne Jahr → nächstes Vorkommen
    const reDm = /(?<![\d./])(\d{1,2})\.(\d{1,2})\.(?![\d])/g;
    while ((m = reDm.exec(t))) {
      const d = +m[1], mo = +m[2];
      if (mo < 1 || mo > 12 || d < 1 || d > 31) continue;
      let y = now.getFullYear(); let dt = new Date(y, mo - 1, d);
      if (daysBetween(now, dt) < -30) y++;
      push(y, mo, d, m.index, 1);
    }
    if (!cands.length) return null;
    const kw = /(mhd|mindestens\s*haltbar|haltbar\s*bis|verbrauchen\s*bis|zu\s*verbrauchen|best\s*before|exp|bbe|bb\b|use\s*by)/gi;
    const kws = []; while ((m = kw.exec(t))) kws.push(m.index);
    const score = (c) => {
      const diff = daysBetween(now, c.d);
      let s = c.kind * 10;
      if (diff < -365) s -= 50; else if (diff < -60) s -= 20; else if (diff < 0) s -= 5;
      if (diff > 3650) s -= 30;
      const near = kws.some((k) => c.idx >= k && c.idx - k < 40);
      if (near) s += 25;
      return s;
    };
    cands.sort((a, b) => score(b) - score(a));
    return iso(cands[0].d);
  }

  /* ---------- Haltbarkeit eines Eintrags ---------- */
  /** effektives Ablaufdatum (MHD bzw. nach dem Öffnen) */
  function effExpiry(it) {
    let e = it.expiry ? parseIso(it.expiry) : null;
    if (it.openedAt && it.openDays) {
      const o = addDays(parseIso(it.openedAt), it.openDays);
      if (!e || o < e) return { d: o, byOpen: true };
    }
    return e ? { d: e, byOpen: false } : null;
  }
  function status(it, now) {
    now = now || new Date();
    const e = effExpiry(it);
    if (!e) return { days: Infinity, level: 'ok', byOpen: false };
    const days = daysBetween(now, e.d);
    const level = days < 0 ? 'bad' : days <= 3 ? 'warn' : 'ok';
    return { days, level, byOpen: e.byOpen, date: iso(e.d) };
  }
  function daysLabel(days) {
    if (days === Infinity) return '–';
    if (days < -1) return 'seit ' + -days + ' T abgelaufen';
    if (days === -1) return 'seit gestern abgelaufen';
    if (days === 0) return 'heute';
    if (days === 1) return 'morgen';
    if (days < 60) return days + ' Tage';
    if (days < 730) return Math.round(days / 30) + ' Monate';
    return Math.round(days / 365) + ' Jahre';
  }
  function durLabel(days) {
    if (days == null || days === Infinity) return '–';
    if (days <= 1) return '1 Tag';
    if (days < 60) return days + ' Tage';
    if (days < 730) return Math.round(days / 30) + ' Monate';
    return Math.round(days / 365) + ' Jahre';
  }
  function shortDays(days) {
    if (days === Infinity) return '–';
    if (days < 0) return 'abgel.';
    if (days === 0) return 'heute';
    if (days < 60) return days + ' T';
    if (days < 730) return Math.round(days / 30) + ' M';
    return Math.round(days / 365) + ' J';
  }

  /* ---------- Open Food Facts ---------- */
  function fromOFF(p) {
    if (!p) return null;
    const name = (p.product_name_de || p.generic_name_de || p.product_name || p.generic_name || '').trim();
    const brand = String(p.brands || '').split(',')[0].trim();
    const tags = p.categories_tags || [];
    const est = estimate(name + ' ' + (p.categories || ''), tags);
    return {
      name: name || (brand ? brand : ''),
      brand,
      qty: String(p.quantity || '').trim(),
      img: p.image_front_small_url || p.image_small_url || p.image_front_url || '',
      est,
    };
  }

  const api = { CATS, LOCS, cat, loc, estimate, catDefaults, findDate, iso, parseIso, addDays, daysBetween, effExpiry, status, daysLabel, durLabel, shortDays, fromOFF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Lib = api;
})(typeof self !== 'undefined' ? self : this);
