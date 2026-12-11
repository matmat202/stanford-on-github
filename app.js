import { R, I, codeSpans, topicQuery, filterRepos, sortRepos, filterIssues, sortIssues, isQuiet, staleFrom, issueWhen, fmtStars, fmtGain, ago, asOf, staleNote, unrankedNote, isNew, encodeState, decodeState, loosenings, siteLink } from './sog-logic.js';

const $ = (id) => document.getElementById(id);
const PAGE = 50;
const KIND_LABEL = { '': 'Everything', lab: 'Labs & research', course: 'Courses', club: 'Clubs & students' };
// The group table's Kind column: the long labels pushed Stars, the column it is ranked by, off a phone's screen.
const KIND_SHORT = { lab: 'Lab', course: 'Course', club: 'Club' };
let D = null;
let orgKind = new Map();
let orgName = new Map();
let repoBy = new Map();
let orgBy = new Map();
const state = { view: 'repos', quiet: false, first: false, kind: '', lang: '', org: '', q: '', sort: 'stars', shown: PAGE };
// The visitor's own calendar date, for the words "today" and "N days ago".
const TODAY = ((d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date());
const fmt = (n) => n.toLocaleString('en-US');

function row(r, i) {
  const li = document.createElement('li');
  const rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = `${i + 1}`;
  const body = document.createElement('div');
  const a = document.createElement('a');
  a.className = 'nm'; a.href = `https://github.com/${r[R.NAME]}`; a.target = '_blank'; a.rel = 'noopener';
  const [o, n] = r[R.NAME].split('/');
  const os = document.createElement('span'); os.className = 'o'; os.textContent = `${o}/`;
  a.append(os, n);
  body.append(a);
  if (r[R.DESC]) { const d = document.createElement('div'); d.className = 'd'; withCode(d, r[R.DESC]); body.append(d); }
  const m = document.createElement('div'); m.className = 'm';
  const s = document.createElement('span'); s.className = 's'; s.textContent = `★ ${fmtStars(r[R.STARS])}`;
  s.title = `${fmt(r[R.STARS])} stars`;
  m.append(s);
  if (state.sort === 'rising') {
    const g = document.createElement('span'); g.className = 's gain'; g.textContent = `${fmtGain(r[R.GAIN])} stars`;
    g.title = `${fmt(r[R.GAIN])} stars gained between ${D.gain_since} and ${D.fetched}`;
    m.append(g);
  }
  if (r[R.LANG]) { const l = document.createElement('span'); l.textContent = r[R.LANG]; m.append(l); }
  const p = document.createElement('span');
  p.textContent = state.sort === 'new' ? `created ${ago(r[R.CREATED], asOf(D.fetched, TODAY))}` : `pushed ${ago(r[R.PUSHED], asOf(D.fetched, TODAY))}`;
  m.append(p);
  if (r[R.ARCHIVED]) { const x = document.createElement('span'); x.className = 'arch'; x.textContent = 'archived'; m.append(x); }
  for (const t of r[R.TOPICS].slice(0, 3)) {
    const x = document.createElement('button'); x.type = 'button'; x.className = 'tag'; x.dataset.q = topicQuery(t); x.textContent = t;
    x.title = `Search for ${topicQuery(t)}`;
    m.append(x);
  }
  if (state.org !== r[R.ORG]) m.append(orgButton(r[R.ORG]));
  body.append(m);
  li.append(rk, body);
  return li;
}

function orgButton(org) {
  const b = document.createElement('button'); b.type = 'button'; b.dataset.org = org;
  b.textContent = `all from ${orgName.get(org) || org}`;
  return b;
}

// Text with its `code` drawn as <code>, built as nodes so a title can never inject markup.
function withCode(el, text) {
  for (const [s, code] of codeSpans(text)) {
    if (!code) { el.append(s); continue; }
    const c = document.createElement('code'); c.textContent = s; el.append(c);
  }
  return el;
}

function issueRow(i, k) {
  const r = repoBy.get(i[I.REPO]);
  const li = document.createElement('li');
  const rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = `${k + 1}`;
  const body = document.createElement('div');
  const a = document.createElement('a');
  a.className = 'it'; a.href = `https://github.com/${i[I.REPO]}/issues/${i[I.NUM]}`; a.target = '_blank'; a.rel = 'noopener';
  withCode(a, i[I.TITLE]);
  const where = document.createElement('div'); where.className = 'ir';
  where.textContent = `${i[I.REPO]} #${i[I.NUM]}`;
  body.append(a, where);
  const m = document.createElement('div'); m.className = 'm';
  const s = document.createElement('span'); s.className = 's'; s.textContent = `★ ${fmtStars(r[R.STARS])}`;
  s.title = `${fmt(r[R.STARS])} stars on the repo`;
  m.append(s);
  if (r[R.LANG]) { const l = document.createElement('span'); l.textContent = r[R.LANG]; m.append(l); }
  const u = document.createElement('span');
  const c = i[I.COMMENTS];
  u.textContent = `${issueWhen(i, asOf(D.issues_fetched, TODAY))} · ${c ? `${c} ${c === 1 ? 'comment' : 'comments'}` : 'no comments'}`;
  m.append(u);
  if (isQuiet(r, D.issues_fetched)) { const x = document.createElement('span'); x.className = 'arch'; x.textContent = `repo quiet since ${r[R.PUSHED].slice(0, 7)}`; m.append(x); }
  for (const t of i[I.LABELS].slice(0, 3)) { const x = document.createElement('span'); x.className = 'tag'; x.textContent = t; m.append(x); }
  if (state.org !== r[R.ORG]) m.append(orgButton(r[R.ORG]));
  body.append(m);
  li.append(rk, body);
  return li;
}

const matching = (st) => st.view === 'issues'
  ? filterIssues(D.issues, repoBy, orgKind, { ...st, fetched: D.issues_fetched, orgName })
  : filterRepos(D.repos, orgKind, { ...st, fetched: D.fetched, orgName });

// What each way out says: "Any language (12)", "Without “rust” (40)".
function loosenLabel(c) {
  if (c.what === 'org') return `All groups, not just ${orgName.get(state.org) || state.org}`;
  if (c.what === 'lang') return `Any language, not just ${state.lang}`;
  if (c.what === 'kind') return `Everything, not just ${KIND_LABEL[state.kind].toLowerCase()}`;
  if (c.what === 'sort') return state.sort === 'new' ? 'Any year, by stars' : 'Every repo, by stars';
  if (c.what === 'quiet') return 'Include quiet repos';
  if (c.what === 'first') return 'Include help wanted issues';
  if (c.what === 'q') return `Without the search “${c.word}”`;
  return `Without “${c.word}”`;
}

function draw() {
  const issues = state.view === 'issues';
  const list = issues ? sortIssues(matching(state)) : sortRepos(matching(state), state.sort);
  const unit = issues ? ['open issue', 'open issues'] : ['repo', 'repos'];
  const bits = [`${fmt(list.length)} ${list.length === 1 ? unit[0] : unit[1]}`];
  if (issues) { const n = new Set(list.map((i) => i[I.REPO])).size; bits[0] += ` in ${fmt(n)} ${n === 1 ? 'repo' : 'repos'}`; }
  if (state.kind) bits.push(KIND_LABEL[state.kind].toLowerCase());
  if (state.lang) bits.push(state.lang);
  if (!issues && state.sort === 'new') bits.push(`created in the year to ${D.fetched}`);
  if (!issues && state.sort === 'rising') {
    bits.push(`by stars gained from ${D.gain_since} to ${D.fetched}`);
    const note = unrankedNote(matching({ ...state, sort: 'stars' }).length - list.length, D.gain_since);
    if (note) bits.push(note);
  }
  if (issues && state.first) bits.push('labelled good first issue');
  if (issues) bits.push(state.quiet ? 'including quiet repos' : 'active repos only');
  $('status').textContent = bits.join(' · ');
  // The toggle says what it would keep of what the other filters show: "(9 of 20)".
  if (issues) $('firstN').textContent = `(${fmt(matching({ ...state, first: true }).length)} of ${fmt(matching({ ...state, first: false }).length)})`;
  const slot = $('orgSlot');
  slot.replaceChildren();
  if (state.org) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'orgchip';
    b.textContent = `${orgName.get(state.org) || state.org} ✕`;
    b.setAttribute('aria-label', `Stop filtering to ${orgName.get(state.org) || state.org}`);
    b.addEventListener('click', () => set({ org: '' }));
    slot.append(b);
  }
  drawOrgCard();
  const ol = $('repos');
  ol.replaceChildren();
  if (!list.length) {
    const li = document.createElement('li'); li.className = 'empty';
    const ways = loosenings(state, (st) => matching(st).length);
    li.textContent = ways.length ? 'Nothing matches all of that. Closest:' : 'Nothing matches. Try other words.';
    if (ways.length) {
      const ul = document.createElement('ul'); ul.className = 'ways';
      for (const c of ways) {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.what = c.what;
        b.textContent = `${loosenLabel(c)} (${fmt(c.n)})`;
        b.addEventListener('click', () => set(c.patch));
        const w = document.createElement('li'); w.append(b); ul.append(w);
      }
      li.append(ul);
    }
    ol.append(li);
  }
  const stale = issues ? staleFrom(list, D.issues_fetched) : -1;
  list.slice(0, state.shown).forEach((x, i) => {
    if (i === stale) {
      const li = document.createElement('li'); li.className = 'sep';
      const n = list.length - stale;
      li.textContent = `${stale ? 'Below' : 'All of these'}: ${fmt(n)} ${n === 1 ? 'issue' : 'issues'} with no activity in over a year. Still open, but comment to check it is wanted before you start.`;
      ol.append(li);
    }
    ol.append(issues ? issueRow(x, i) : row(x, i));
  });
  const more = $('more');
  more.hidden = list.length <= state.shown;
  more.textContent = `Show more (${fmt(list.length - state.shown)} left)`;
}

// Filtered to one group, say what it is and where it lives: its profile's own words, its
// counts, and links to its GitHub page and website. Nothing else on the page links to an org.
function drawOrgCard() {
  const card = $('orgCard');
  const o = state.org && orgBy.get(state.org);
  card.hidden = !o;
  if (!o) { card.replaceChildren(); return; }
  const h = document.createElement('div'); h.className = 'oh';
  const nm = document.createElement('strong'); nm.textContent = o.name;
  h.append(nm, ` · ${KIND_SHORT[o.kind]} · ${fmt(o.repos)} ${o.repos === 1 ? 'repo' : 'repos'} · ★ ${fmt(o.stars)}`);
  card.replaceChildren(h);
  const words = o.verified || o.desc;
  if (words) { const d = document.createElement('div'); d.className = 'od'; d.textContent = words; card.append(d); }
  const links = document.createElement('div'); links.className = 'ol';
  const link = (href, text) => { const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = text; return a; };
  links.append(link(`https://github.com/${o.login}`, `github.com/${o.login}`));
  const site = siteLink(o.site, o.site_check, D.sites_checked);
  if (site) {
    if (site.href) links.append(link(site.href, site.label));
    else { const x = document.createElement('span'); x.className = 'gone'; x.textContent = site.label; links.append(x); }
  }
  card.append(links);
  if (site?.note) { const n = document.createElement('div'); n.className = 'sn'; n.textContent = `${site.label} ${site.note}.`; card.append(n); }
}

function sync() {
  history.replaceState(null, '', location.pathname + encodeState(state));
  for (const b of document.querySelectorAll('#kinds button')) b.setAttribute('aria-pressed', String(b.dataset.k === state.kind));
  $('lang').value = state.lang;
  $('sort').value = state.sort;
  for (const b of document.querySelectorAll('#views button')) b.setAttribute('aria-pressed', String(b.dataset.v === state.view));
  $('sortWrap').hidden = state.view === 'issues';
  $('quietRow').hidden = state.view !== 'issues';
  $('quiet').checked = state.quiet;
  $('firstRow').hidden = state.view !== 'issues';
  $('first').checked = state.first;
  if ($('q').value !== state.q) $('q').value = state.q;
}

function set(patch) {
  Object.assign(state, patch, { shown: PAGE });
  sync(); draw();
  if ('org' in patch && patch.org) window.scrollTo({ top: $('kinds').offsetTop - 8 });
}

function drawTable() {
  const t = document.createElement('table');
  t.innerHTML = '<tr><th>Group</th><th>Kind</th><th class="r">Repos</th><th class="r">Stars</th></tr>';
  for (const o of D.orgs) {
    const tr = document.createElement('tr');
    const g = document.createElement('td');
    const b = document.createElement('button'); b.type = 'button'; b.dataset.org = o.login; b.textContent = o.name;
    g.append(b);
    if (o.name.toLowerCase() !== o.login.toLowerCase()) g.append(` (${o.login})`);
    const k = document.createElement('td'); k.textContent = KIND_SHORT[o.kind];
    const n = document.createElement('td'); n.className = 'r'; n.textContent = fmt(o.repos);
    const s = document.createElement('td'); s.className = 'r'; s.textContent = fmt(o.stars);
    tr.append(g, k, n, s); t.append(tr);
  }
  $('table').replaceChildren(t);
}

async function main() {
  try { D = await (await fetch('data/repos.json')).json(); }
  catch { $('sub').textContent = 'Could not load the data. Try reloading.'; return; }
  orgKind = new Map(D.orgs.map((o) => [o.login, o.kind]));
  orgName = new Map(D.orgs.map((o) => [o.login, o.name]));
  repoBy = new Map(D.repos.map((r) => [r[R.NAME], r]));
  orgBy = new Map(D.orgs.map((o) => [o.login, o]));
  $('ifetched').textContent = D.issues_fetched;
  const openNow = filterIssues(D.issues, repoBy, orgKind, { fetched: D.issues_fetched }).length;
  $('issuesTab').textContent = `Good first issues (${fmt(openNow)})`;
  for (const b of document.querySelectorAll('#views button')) b.addEventListener('click', () => set({ view: b.dataset.v }));
  const newCount = D.repos.filter((r) => isNew(r, D.fetched)).length;
  $('sub').textContent = `${fmt(D.repos.length)} public repos from ${fmt(D.orgs.length)} Stanford labs, courses and student groups ` +
    `on GitHub, ranked by stars. ${fmt(newCount)} were created in the last year.` +
    (staleNote(D.fetched, TODAY) ? ` ${staleNote(D.fetched, TODAY)}` : '');
  $('fetched').textContent = D.fetched;
  const ul = $('kinds');
  for (const k of ['', 'lab', 'course', 'club']) {
    const li = document.createElement('li');
    const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k; b.textContent = KIND_LABEL[k];
    b.addEventListener('click', () => set({ kind: k }));
    li.append(b); ul.append(li);
  }
  const lang = $('lang');
  lang.append(new Option('Any language', ''), ...D.languages.slice(0, 30).map((l) => new Option(l, l)));
  Object.assign(state, decodeState(location.search, { langs: new Set(D.languages.slice(0, 30)), orgs: new Set(orgKind.keys()) }));
  // With no earlier fetch far enough back there is nothing to rank a gain by.
  if (!D.gain_since) { $('risingOpt').remove(); if (state.sort === 'rising') state.sort = 'stars'; }
  drawTable(); sync(); draw();
  lang.addEventListener('change', () => set({ lang: lang.value }));
  $('sort').addEventListener('change', () => set({ sort: $('sort').value }));
  $('quiet').addEventListener('change', () => set({ quiet: $('quiet').checked }));
  $('first').addEventListener('change', () => set({ first: $('first').checked }));
  let t;
  $('q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => set({ q: $('q').value.slice(0, 80) }), 150); });
  $('more').addEventListener('click', () => { state.shown += PAGE * 2; draw(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-org]');
    if (b) set({ org: b.dataset.org });
    const tq = e.target.closest('button[data-q]');
    if (tq) { set({ q: tq.dataset.q }); window.scrollTo({ top: $('kinds').offsetTop - 8 }); }
  });
}

main();
