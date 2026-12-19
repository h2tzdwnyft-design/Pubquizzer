/* PUBQUIZZER – gedeelde functies (geen build nodig, gewoon een los bestand) */
(function (root) {
  'use strict';
  const PQ = {};

  /* ---------- kleine hulpjes ---------- */
  PQ.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  PQ.fmt = function (n) {
    n = Number(n) || 0;
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10).replace('.', ',');
  };

  PQ.uuid = function () {
    if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  };

  PQ.COLORS = ['#ff3d8b', '#ffd23f', '#00d1b2', '#7b5cff', '#ff8a00', '#2ec4ff'];

  PQ.logoHTML = function (cls) {
    const word = 'PUBQUIZZER';
    let h = '<span class="logo ' + (cls || '') + '" aria-label="Pubquizzer">';
    for (let i = 0; i < word.length; i++) {
      h += '<span style="color:' + PQ.COLORS[i % PQ.COLORS.length] + '">' + word[i] + '</span>';
    }
    return h + '</span>';
  };

  PQ.setupMissingHTML = function () {
    return '<div class="card center"><h2>Bijna klaar!</h2>' +
      '<p>De app is nog niet gekoppeld aan Supabase.</p>' +
      '<p>Open <b>config.js</b> in je GitHub-repository en vul je Supabase <i>Project URL</i> en <i>key</i> in.</p></div>';
  };

  /* ---------- tekst vergelijken (spelfouten toestaan) ---------- */
  const STOP = { en: 1, and: 1, de: 1, het: 1, een: 1, the: 1, a: 1, an: 1 };

  function prep(s) {
    let t = String(s == null ? '' : s).toLowerCase();
    try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* oud toestel */ }
    t = t.replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/&/g, ' en ');
    let tokens;
    try { tokens = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean); }
    catch (e) { tokens = t.split(/[^a-z0-9]+/).filter(Boolean); }
    const filtered = tokens.filter(function (w) { return !STOP[w]; });
    if (filtered.length) tokens = filtered;
    return {
      compact: tokens.join(''),
      sorted: tokens.slice().sort().join('')
    };
  }
  PQ._prep = prep;

  // Optimal string alignment (Damerau-Levenshtein): verwisselde letters tellen als 1 fout
  PQ.osa = function (a, b) {
    const al = a.length, bl = b.length;
    if (!al) return bl;
    if (!bl) return al;
    const d = [];
    for (let i = 0; i <= al; i++) { d[i] = new Array(bl + 1); d[i][0] = i; }
    for (let j = 0; j <= bl; j++) d[0][j] = j;
    for (let i = 1; i <= al; i++) {
      for (let j = 1; j <= bl; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
      }
    }
    return d[al][bl];
  };

  // Hoeveel typefouten mag een antwoord hebben, afhankelijk van de lengte van het juiste antwoord
  PQ.tolerance = function (n) {
    if (n <= 4) return 0;
    if (n <= 8) return 1;
    if (n <= 14) return 2;
    return 3;
  };

  PQ.matchOne = function (answer, key) {
    const a = prep(answer), k = prep(key);
    if (!a.compact || !k.compact) return false;
    if (a.compact === k.compact) return true;
    // cijfers moeten exact kloppen (1969 is niet 1970)
    if (a.compact.replace(/\D/g, '') !== k.compact.replace(/\D/g, '')) return false;
    const t = PQ.tolerance(k.compact.length);
    if (t === 0) return a.sorted === k.sorted;
    return PQ.osa(a.compact, k.compact) <= t || PQ.osa(a.sorted, k.sorted) <= t;
  };

  PQ.matchAny = function (answer, keys) {
    if (!answer || !keys) return false;
    for (let i = 0; i < keys.length; i++) if (PQ.matchOne(answer, keys[i])) return true;
    return false;
  };

  /* ---------- automatisch nakijken ---------- */
  // q: vraag-rij, key: {a1:[], a2:[]}, ans: {answer1, answer2} of null
  PQ.grade = function (q, key, ans) {
    key = key || { a1: [], a2: [] };
    const a1 = ans ? String(ans.answer1 || '').trim() : '';
    const a2 = ans ? String(ans.answer2 || '').trim() : '';
    let c1 = false, c2 = null, score = 0;
    const p1 = Number(q.points) || 0;
    const p2 = q.points2 == null ? p1 : Number(q.points2) || 0;
    if (q.qtype === 'mc') {
      c1 = !!a1 && !!(key.a1 || [])[0] && a1.toUpperCase() === String(key.a1[0]).trim().toUpperCase();
      score = c1 ? p1 : 0;
    } else if (q.qtype === 'month') {
      c1 = !!PQ.monthNum(a1) && PQ.monthNum(a1) === Number((key.a1 || [])[0]);
      score = c1 ? p1 : 0;
    } else if (q.qtype === 'est') {
      c1 = false; score = 0; // schattingen worden samen beoordeeld: zie PQ.gradeEstimates
    } else if (q.qtype === 'two') {
      c1 = PQ.matchAny(a1, key.a1);
      c2 = PQ.matchAny(a2, key.a2);
      score = (c1 ? p1 : 0) + (c2 ? p2 : 0);
    } else {
      c1 = PQ.matchAny(a1, key.a1);
      score = c1 ? p1 : 0;
    }
    return { c1: c1, c2: c2, score: score };
  };


  // Schattingen: wie er het dichtst bij zit krijgt alle punten, wie er het verst naast zit 0.
  // De teams daartussen krijgen een evenredig deel (per verschillende afstand een trapje, afgerond op halve punten).
  PQ.gradeEstimates = function (q, key, answers, teamIds) {
    const truth = PQ.parseNumber(key && key.a1 ? key.a1[0] : null);
    const p = Number(q.points) || 0;
    const out = {}, dists = [];
    teamIds.forEach(function (id) {
      const a = (answers || []).find(function (x) { return x.team_id === id; });
      const g = a ? PQ.parseNumber(a.answer1) : null;
      if (g === null || truth === null) out[id] = { score: 0, diff: null, guess: null, rank: null };
      else { const d = Math.abs(g - truth); out[id] = { score: 0, diff: d, guess: g, rank: null }; dists.push(d); }
    });
    const levels = Array.from(new Set(dists)).sort(function (x, y) { return x - y; });
    const n = levels.length;
    teamIds.forEach(function (id) {
      const o = out[id];
      if (o.diff === null) return;
      const i = levels.indexOf(o.diff);
      const frac = n <= 1 ? 1 : (n - 1 - i) / (n - 1);
      o.score = Math.round(p * frac * 2) / 2;
      o.rank = i + 1;
    });
    return out;
  };

  PQ.scoreFor = function (q, c1, c2) {
    const p1 = Number(q.points) || 0;
    const p2 = q.points2 == null ? p1 : Number(q.points2) || 0;
    if (q.qtype === 'two') return (c1 ? p1 : 0) + (c2 ? p2 : 0);
    return c1 ? p1 : 0;
  };

  PQ.maxPoints = function (q) {
    const p1 = Number(q.points) || 0;
    if (q.qtype === 'two') return p1 + (q.points2 == null ? p1 : Number(q.points2) || 0);
    return p1;
  };

  /* ---------- klassement ---------- */
  PQ.ranking = function (teams, grades, questionIds) {
    const m = new Map();
    teams.forEach(function (t) { m.set(t.id, { team: t, total: 0 }); });
    grades.forEach(function (g) {
      if (questionIds && !questionIds.has(g.question_id)) return;
      const e = m.get(g.team_id);
      if (e) e.total += Number(g.score) || 0;
    });
    const arr = Array.from(m.values());
    arr.sort(function (x, y) { return y.total - x.total || x.team.name.localeCompare(y.team.name, 'nl'); });
    let rank = 0;
    arr.forEach(function (e, i) {
      if (i === 0 || e.total !== arr[i - 1].total) rank = i + 1;
      e.rank = rank;
    });
    return arr;
  };

  /* ---------- media (YouTube / Spotify / mp3) ---------- */
  PQ.parseMedia = function (url) {
    url = String(url || '').trim();
    if (!url) return null;
    let m;
    if ((m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/|music\.youtube\.com\/watch\?(?:.*&)?v=)([A-Za-z0-9_-]{11})/))) {
      return { kind: 'youtube', id: m[1] };
    }
    if ((m = url.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|episode|album|playlist)\/([A-Za-z0-9]+)/))) {
      return { kind: 'spotify', id: m[2], type: m[1], embed: 'https://open.spotify.com/embed/' + m[1] + '/' + m[2] + '?utm_source=generator' };
    }
    if (/\.(mp3|m4a|ogg|wav)(\?.*)?$/i.test(url)) return { kind: 'audio', url: url };
    return null;
  };

  /* ---------- stappen van de quiz (host) ---------- */
  // rounds: [{id,name,description,questions:[...]}] (al gesorteerd)
  PQ.buildSteps = function (rounds) {
    const steps = [{ phase: 'lobby', label: 'Lobby – teams melden zich aan' }];
    rounds.forEach(function (r, ri) {
      steps.push({ phase: 'round', round: r, ri: ri, label: 'Ronde ' + (ri + 1) + ': ' + r.name });
      (r.questions || []).forEach(function (q, qi) {
        const tag = 'R' + (ri + 1) + ' V' + (qi + 1);
        steps.push({ phase: 'question', round: r, ri: ri, q: q, qi: qi, label: tag + ' – vraag' });
        steps.push({ phase: 'reveal', round: r, ri: ri, q: q, qi: qi, label: tag + ' – antwoord' });
      });
      steps.push({ phase: 'scores', round: r, ri: ri, label: 'Tussenstand na ronde ' + (ri + 1) });
    });
    steps.push({ phase: 'final', label: 'Eindstand' });
    return steps;
  };

  PQ.nextLabel = function (step) {
    if (!step) return '';
    return ({
      lobby: 'Terug naar lobby',
      round: 'Start ronde',
      question: 'Volgende vraag',
      reveal: 'Toon antwoord',
      scores: 'Tussenstand',
      final: 'Eindstand'
    })[step.phase] || 'Volgende';
  };

  /* ---------- Excel inlezen en controleren ---------- */
  function headerKey(s) {
    let t = String(s == null ? '' : s).toLowerCase();
    try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* */ }
    return t.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }
  PQ._headerKey = headerKey;

  function isBlank(v) { return v == null || String(v).trim() === ''; }
  function txt(v) { return v == null ? '' : String(v).trim(); }
  function splitAnswers(v) {
    return String(v == null ? '' : v).split(/[;\n|]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function pick(r, names) {
    for (let i = 0; i < names.length; i++) if (!isBlank(r[names[i]])) return r[names[i]];
    return '';
  }

  const TYPE_MAP = {
    open: 'open', open_vraag: 'open',
    meerkeuze: 'mc', mc: 'mc', multiple_choice: 'mc', keuze: 'mc',
    dubbel: 'two', twee: 'two', twee_open: 'two', '2_open': 'two', two: 'two', dubbel_open: 'two',
    schatting: 'est', schat: 'est', jaar: 'est', jaartal: 'est', getal: 'est', estimate: 'est',
    maand: 'month', month: 'month'
  };
  const LETTERS = ['a', 'b', 'c', 'd', 'e', 'f'];


  /* ---------- maanden en getallen ---------- */
  PQ.MONTHS = ['Januari', 'Februari', 'Maart', 'April', 'Mei', 'Juni', 'Juli', 'Augustus', 'September', 'Oktober', 'November', 'December'];
  PQ.MONTHS_SHORT = ['Jan', 'Feb', 'Mrt', 'Apr', 'Mei', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dec'];
  PQ.monthNum = function (v) {
    const t = String(v == null ? '' : v).trim().toLowerCase();
    if (!t) return 0;
    if (/^\d{1,2}$/.test(t)) { const n = Number(t); return n >= 1 && n <= 12 ? n : 0; }
    const map = { jan: 1, feb: 2, mar: 3, maa: 3, mrt: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dec: 12 };
    return map[t.slice(0, 3)] || 0;
  };
  PQ.parseNumber = function (v) {
    const t = String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };

  // rows: lijst objecten uit blad "Vragen"; ronde: lijst [veld, waarde] uit blad "Ronde"
  PQ.parseRound = function (rows, ronde) {
    const errors = [], warnings = [];
    const info = {};
    (ronde || []).forEach(function (r) {
      if (!r || isBlank(r[0])) return;
      info[headerKey(r[0])] = txt(r[1]);
    });
    const name = info.naam || info.ronde || info.naam_ronde || '';
    if (!name) errors.push('Blad "Ronde": veld "Naam" ontbreekt of is leeg.');
    let position = null;
    if (!isBlank(info.volgorde)) {
      const n = Number(String(info.volgorde).replace(',', '.'));
      if (Number.isFinite(n)) position = Math.round(n); else warnings.push('Volgorde "' + info.volgorde + '" is geen getal en wordt genegeerd.');
    }

    const questions = [];
    const stats = { count: 0, points: 0, types: { open: 0, mc: 0, two: 0, est: 0, month: 0 } };

    (rows || []).forEach(function (raw, idx) {
      const rowNo = idx + 2;
      const r = {};
      Object.keys(raw).forEach(function (k) { r[headerKey(k)] = raw[k]; });
      const vals = Object.keys(r).map(function (k) { return r[k]; });
      if (vals.every(isBlank)) return;
      const where = 'Vragen, rij ' + rowNo + ': ';
      const err = function (m) { errors.push(where + m); };

      const question = txt(pick(r, ['vraag']));
      if (!question) { err('de vraag ontbreekt.'); return; }

      let qtype = TYPE_MAP[headerKey(pick(r, ['type', 'vraagtype']))];
      if (!qtype) {
        const given = txt(pick(r, ['type', 'vraagtype']));
        err(given ? 'type "' + given + '" is onbekend (gebruik open, meerkeuze, dubbel, schatting of maand).' : 'type ontbreekt (open, meerkeuze, dubbel, schatting of maand).');
        return;
      }

      const q = { qtype: qtype, question: question, a1: [], a2: [] };
      const j1 = pick(r, ['juist_1', 'antwoord', 'antwoord_1', 'juist']);
      const j2 = pick(r, ['juist_2', 'antwoord_2']);

      if (qtype === 'mc') {
        const opts = LETTERS.map(function (l) { return txt(r['optie_' + l]); });
        let last = -1;
        opts.forEach(function (o, i) { if (o) last = i; });
        const options = opts.slice(0, last + 1);
        if (options.length < 2) { err('meerkeuze heeft minstens 2 opties nodig (optie_a, optie_b, …).'); return; }
        if (options.some(function (o) { return !o; })) { err('er zit een lege optie tussen de opties (vul optie_a, optie_b, … aaneengesloten in).'); return; }
        q.options = options;
        const first = splitAnswers(j1)[0] || '';
        let letter = '';
        if (/^[a-f]$/i.test(first)) letter = first.toUpperCase();
        else if (first) {
          const k = options.findIndex(function (o) { return PQ.matchOne(first, o) || PQ.matchOne(o, first); });
          if (k >= 0) letter = LETTERS[k].toUpperCase();
        }
        if (!letter) { err('juist_1 moet een letter zijn (A, B, …) of exact een van de opties.'); return; }
        if (letter.charCodeAt(0) - 65 >= options.length) { err('juist_1 (' + letter + ') bestaat niet bij de ingevulde opties.'); return; }
        q.a1 = [letter];
      } else if (qtype === 'month') {
        const mn = PQ.monthNum(splitAnswers(j1)[0] || '');
        if (!mn) { err('juist_1 moet een maand zijn (bijvoorbeeld augustus of 8).'); return; }
        q.a1 = [String(mn)];
      } else if (qtype === 'est') {
        const n = PQ.parseNumber(splitAnswers(j1)[0] || '');
        if (n === null) { err('juist_1 moet een getal zijn (bijvoorbeeld 1985).'); return; }
        q.a1 = [String(n)];
      } else if (qtype === 'two') {
        q.a1 = splitAnswers(j1);
        q.a2 = splitAnswers(j2);
        if (!q.a1.length) { err('juist_1 ontbreekt.'); return; }
        if (!q.a2.length) { err('juist_2 ontbreekt (bij type dubbel zijn er twee antwoorden).'); return; }
        q.label1 = txt(r.label_1) || 'Antwoord 1';
        q.label2 = txt(r.label_2) || 'Antwoord 2';
      } else {
        q.a1 = splitAnswers(j1);
        if (!q.a1.length) { err('juist_1 ontbreekt.'); return; }
      }

      // punten
      const toNum = function (v, label) {
        if (isBlank(v)) return null;
        const n = Number(String(v).replace(',', '.'));
        if (!Number.isFinite(n) || n < 0) { err(label + ' "' + v + '" is geen geldig getal.'); return NaN; }
        return n;
      };
      let p = toNum(r.punten, 'punten');
      if (Number.isNaN(p)) return;
      if (p === null) { p = 1; warnings.push(where + 'geen punten ingevuld, 1 punt gebruikt.'); }
      q.points = p;
      if (qtype === 'two') {
        const p2 = toNum(r.punten_2, 'punten_2');
        if (Number.isNaN(p2)) return;
        q.points2 = p2 === null ? p : p2;
      }

      // media
      const media = txt(pick(r, ['media_link', 'media', 'muziek_link', 'link']));
      if (media) {
        q.media_url = media;
        if (!PQ.parseMedia(media)) warnings.push(where + 'media_link niet herkend (verwacht YouTube, Spotify of een mp3-link).');
      }
      const img = txt(pick(r, ['afbeelding_link', 'afbeelding', 'plaatje']));
      if (img) q.image_url = img;
      const st = toNum(r.start_sec, 'start_sec');
      if (Number.isNaN(st)) return;
      if (st !== null) q.start_sec = Math.round(st);
      const pl = toNum(r.speel_sec, 'speel_sec');
      if (Number.isNaN(pl)) return;
      if (pl !== null) q.play_sec = Math.round(pl);
      const note = txt(pick(r, ['toelichting', 'uitleg']));
      if (note) q.note = note;

      questions.push(q);
      stats.count++;
      stats.types[qtype]++;
      stats.points += PQ.maxPoints(q);
    });

    if (!questions.length && !errors.length) errors.push('Blad "Vragen": geen vragen gevonden.');

    return {
      name: name,
      payload: { name: name, description: info.omschrijving || '', position: position, questions: questions },
      errors: errors,
      warnings: warnings,
      stats: stats
    };
  };

  /* ---------- Supabase ---------- */
  PQ.client = function () {
    const c = root.PQ_CONFIG || {};
    if (!c.SUPABASE_URL || !c.SUPABASE_KEY || /PLAK_HIER/i.test(c.SUPABASE_URL + c.SUPABASE_KEY)) return null;
    if (!root.supabase || !root.supabase.createClient) return null;
    return root.supabase.createClient(c.SUPABASE_URL, c.SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  };

  PQ.confetti = function (host, n) {
    n = n || 50;
    let h = '';
    for (let i = 0; i < n; i++) {
      const c = PQ.COLORS[i % PQ.COLORS.length];
      h += '<i style="left:' + Math.round(Math.random() * 100) + '%;background:' + c +
        ';animation-delay:' + (Math.random() * 4).toFixed(2) + 's;animation-duration:' + (3 + Math.random() * 3).toFixed(2) + 's"></i>';
    }
    host.innerHTML = h;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PQ;
  root.PQ = PQ;
})(typeof window !== 'undefined' ? window : globalThis);
