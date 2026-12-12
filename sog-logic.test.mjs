// node site/sog-logic.test.mjs — the page's pure logic, plus the shipped data checked
// against the rules that read it. Exit 1 on any failure.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as L from './sog-logic.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log(`FAIL ${name} ${extra}`); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);

const mk = (name, stars, lang, created, pushed, org, desc = '', topics = []) => [name, desc, stars, 0, lang, created, pushed, 0, topics, org];
// five, deliberately out of order (a two-element sort hides comparator bugs)
const repos = [
  mk('b/glove', 7000, 'C', '2014-08-01', '2024-01-01', 'b', 'Word vectors', ['nlp']),
  mk('a/dspy', 38000, 'Python', '2023-01-10', '2026-10-20', 'a', 'Programming, not prompting', ['llm']),
  mk('c/cs336', 4000, 'Python', '2026-03-01', '2026-06-01', 'c', 'Lectures'),
  mk('a/zeta', 7000, 'Python', '2026-10-25', '2026-10-25', 'a', 'Café tools'),
  mk('d/old', 10, 'Julia', '2010-01-01', '2012-01-01', 'd', ''),
];
const kinds = new Map([['a', 'lab'], ['b', 'lab'], ['c', 'course'], ['d', 'club']]);
const F = '2026-10-26';
const names = (l) => l.map((r) => r[0]);

eq('stars desc, ties by name', names(L.sortRepos(repos, 'stars')), ['a/dspy', 'a/zeta', 'b/glove', 'c/cs336', 'd/old']);
eq('active = most recently pushed', names(L.sortRepos(repos, 'active')), ['a/zeta', 'a/dspy', 'c/cs336', 'b/glove', 'd/old']);
ok('sort does not mutate', repos[0][0] === 'b/glove');
eq('kind filter', names(L.filterRepos(repos, kinds, { kind: 'course', fetched: F })), ['c/cs336']);
eq('language filter', names(L.filterRepos(repos, kinds, { lang: 'Julia', fetched: F })), ['d/old']);
eq('org filter', names(L.filterRepos(repos, kinds, { org: 'a', fetched: F })), ['a/dspy', 'a/zeta']);
eq('new = created within a year of the snapshot', names(L.filterRepos(repos, kinds, { sort: 'new', fetched: F })), ['c/cs336', 'a/zeta']);
ok('new is relative to the snapshot, not to today', L.isNew(mk('x', 1, '', '2026-01-01', '', 'a'), '2026-06-01') && !L.isNew(mk('x', 1, '', '2026-01-01', '', 'a'), '2027-06-01'));
ok('exactly 365 days is still new', L.isNew(mk('x', 1, '', '2025-10-26', '', 'a'), F));
ok('366 days is not', !L.isNew(mk('x', 1, '', '2025-10-25', '', 'a'), F));
ok('created after the snapshot is not new', !L.isNew(mk('x', 1, '', '2026-11-01', '', 'a'), F));
ok('created on the snapshot day is new', L.isNew(mk('x', 1, '', F, '', 'a'), F));
{ // Same push day: stars decide, then the name — and the three keys disagree, so each is tested.
  const tie = [mk('a/low', 5, '', '', '2026-10-01', 'a'), mk('c/hi', 9, '', '', '2026-10-01', 'c'), mk('b/hi', 9, '', '', '2026-10-01', 'b'), mk('z/new', 1, '', '', '2026-10-02', 'z')];
  eq('active: same day, more stars first, then by name', names(L.sortRepos(tie, 'active')), ['z/new', 'b/hi', 'c/hi', 'a/low']);
}
eq('search name+desc+topics', names(L.filterRepos(repos, kinds, { q: 'nlp', fetched: F })), ['b/glove']);
eq('search accent-blind', names(L.filterRepos(repos, kinds, { q: 'cafe', fetched: F })), ['a/zeta']);
eq('every word must match', names(L.filterRepos(repos, kinds, { q: 'python lectures', fetched: F })), ['c/cs336']);
{ // Plurals: the stem is a prefix of both forms, so the singular and the plural both match.
  const pl = [mk('a/bot', 9, 'Python', '', '', 'a', 'A robot arm'), mk('a/lib', 8, 'C', '', '', 'a', 'Shared library'),
    mk('a/llm', 7, 'Python', '', '', 'a', 'Small LLMs'), mk('a/cls', 6, 'Java', '', '', 'a', 'Class corpus analysis')];
  eq('plural finds the singular', names(L.filterRepos(pl, kinds, { q: 'robots', fetched: F })), ['a/bot']);
  eq('-ies plural finds -y', names(L.filterRepos(pl, kinds, { q: 'libraries', fetched: F })), ['a/lib']);
  eq('singular still finds the plural', names(L.filterRepos(pl, kinds, { q: 'llm', fetched: F })), ['a/llm']);
  eq('-ss/-us/-is are not plurals', ['class', 'corpus', 'analysis', 'bus', 'robots'].map(L.stem), ['class', 'corpus', 'analysis', 'bus', 'robot']);
  eq('words the cut would change stay whole', ['news', 'series', 'species'].map(L.stem), ['news', 'series', 'species']);
  const isr = new Map([['a/bot', mk('a/bot', 9, '', '', '2026-10-20', 'a', 'A robot arm')]]);
  eq('issues search takes plurals too', L.filterIssues([['a/bot', 1, 'Fix arm', [], '', '2026-10-20', 0]], isr, kinds, { q: 'robots', fetched: F }).map((i) => i[0]), ['a/bot']);
}
{ // Word forms: a search word finds its other forms through a root, as a whole word only.
  const wf = [mk('a/p1', 9, 'Python', '', '', 'a', 'A dependency parsing toolkit'), mk('a/p2', 8, 'C', '', '', 'a', 'Parse logs fast'),
    mk('a/sp', 7, 'C', '', '', 'a', 'Sparse matrix comparison'), mk('a/pl', 6, 'Python', '', '', 'a', 'Motion planning for arms'),
    mk('a/ae', 5, 'C', '', '', 'a', 'Plane geometry'), mk('a/op', 4, 'Julia', '', '', 'a', 'Convex optimization'),
    mk('a/gn', 3, 'Python', '', '', 'a', 'Text generator'), mk('a/gl', 2, 'Python', '', '', 'a', 'General purpose tools'),
    mk('a/rt', 1, 'Python', '', '', 'a', 'Dense retrieval'), mk('a/vi', 1, 'Python', '', '', 'a', 'Visit counter'),
    mk('a/ct', 1, 'C++', '', '', 'a', 'Robot controller')];
  const q = (s) => names(L.filterRepos(wf, kinds, { q: s, fetched: F }));
  eq('"parser" finds parsing and parse', q('parser'), ['a/p1', 'a/p2']);
  eq('a root matches only at the start of a word ("sparse", "comparison" are not "pars")', q('parsers'), ['a/p1', 'a/p2']);
  eq('"planner" finds planning through the undone double', q('planner'), ['a/pl']);
  eq('an undone double does not take the -e ending ("plane")', q('planned'), ['a/pl']);
  eq('"optimizer" finds optimization', q('optimizer'), ['a/op']);
  eq('"generation" finds generator but not general', q('generation'), ['a/gn']);
  eq('"retriever" finds retrieval', q('retriever'), ['a/rt']);
  eq('"controlled" finds controller', q('controlled'), ['a/ct']);
  eq('roots under four letters are not used ("vision" is not "vis")', q('vision'), []);
  eq('a word with no ending to cut still matches anywhere', q('gener'), ['a/gn', 'a/gl']);
  eq('roots', ['parser', 'planning', 'optimization', 'generation', 'vision', 'user', 'model', 'c++er'].map(L.root),
     ['pars', 'plan', 'optim', 'generat', '', '', '', '']);
  const isr = new Map([['a/pl', wf[3]]]);
  eq('issues search takes word forms too', L.filterIssues([['a/pl', 1, 'Fix arm', [], '', '2026-10-20', 0]], isr, kinds, { q: 'planner', quiet: true, fetched: F }).map((i) => i[0]), ['a/pl']);
}
{ // The group's display name is searchable, for repos and for issues.
  const on = new Map([['a', 'Intelligent Systems Lab'], ['c', 'Convex Group']]);
  eq('search reaches the org display name', names(L.filterRepos(repos, kinds, { q: 'intelligent systems', fetched: F, orgName: on })), ['a/dspy', 'a/zeta']);
  eq('org name combines with other words', names(L.filterRepos(repos, kinds, { q: 'convex lectures', fetched: F, orgName: on })), ['c/cs336']);
  eq('no orgName given, no match', names(L.filterRepos(repos, kinds, { q: 'intelligent', fetched: F })), []);
  eq('issues search reaches the org name', L.filterIssues([['c/cs336', 2, 'Typo', [], '', '2026-10-20', 0]], new Map([['c/cs336', mk('c/cs336', 4000, 'Python', '', '2026-10-20', 'c')]]), kinds, { q: 'convex', fetched: F, orgName: on }).map((i) => i[0]), ['c/cs336']);
}
eq('filters combine', names(L.filterRepos(repos, kinds, { kind: 'lab', lang: 'Python', q: 'prompting', fetched: F })), ['a/dspy']);
eq('fmt stars', [5, 999, 1000, 1250, 9999, 38797].map(L.fmtStars), ['5', '999', '1k', '1.3k', '10k', '39k']);
eq('ago', ['2026-10-26', '2026-10-25', '2026-10-01', '2026-04-26', '2024-10-26'].map((d) => L.ago(d, F)), ['today', 'yesterday', '25 days ago', '6 months ago', '2 years ago']);
// 45 days is the first that is not "days", and rounds to one month; 533 days rounds to a year.
const daysBefore = (n) => new Date(Date.parse(F + 'T00:00:00Z') - n * 86400e3).toISOString().slice(0, 10);
eq('ago at its edges, and one is singular', [44, 45, 46, 532, 533, 547, 548].map((n) => L.ago(daysBefore(n), F)),
  ['44 days ago', '1 month ago', '2 months ago', '17 months ago', '1 year ago', '1 year ago', '2 years ago']);
// Words a visitor reads are measured to their today, not the snapshot: a push on the fetch
// day must not still read "today" 17 days later. The snapshot is the floor (a clock set
// earlier than the fetch, or none, changes nothing).
eq('ago is measured to the visitor, floored at the snapshot', [
  L.ago(F, L.asOf(F, '2026-11-12')), L.ago('2026-10-25', L.asOf(F, '2026-11-12')),
  L.ago('2026-10-25', L.asOf(F, '2026-10-20')), L.ago(F, L.asOf(F, undefined)), L.ago(F, L.asOf(F, F)),
], ['17 days ago', '18 days ago', 'yesterday', 'today', 'today']);
eq('stale note from two days on', ['2026-10-26', '2026-10-27', '2026-10-28', '2026-11-12', '2026-10-01', undefined].map((d) => L.staleNote(F, d)),
  ['', '', 'Data from 2026-10-26, 2 days ago.', 'Data from 2026-10-26, 17 days ago.', '', '']);
eq('a search is cut at 80', L.decodeState('?q=' + 'x'.repeat(90), { langs: new Set(), orgs: new Set() }).q.length, 80);
eq('stars at the 10k edge', [L.fmtStars(9999), L.fmtStars(10000), L.fmtStars(10500), L.fmtStars(1000), L.fmtStars(999)], ['10k', '10k', '11k', '1k', '999']);

// --- open first issues ---------------------------------------------------------------
// pushed dates: a/dspy 2026-10-20 (active), b/glove 2024-01-01 (quiet), c/cs336 2026-06-01
// (147 days: active), d/old 2012 (quiet). Five issues, out of order.
const repoBy = new Map(repos.map((r) => [r[0], r]));
const iss = [
  ['c/cs336', 4, 'Fix lecture 3 typo', ['good first issue'], '2026-09-01', '2026-09-02', 0],
  ['a/dspy', 10, 'Add a retry to ParallelEvaluate', ['help wanted'], '2026-01-01', '2026-10-10', 6],
  ['b/glove', 2, 'Port to Python 3', ['good first issue'], '2015-01-01', '2026-10-25', 1],
  ['a/dspy', 12, 'Docs: café example', ['good first issue', 'docs'], '2026-09-01', '2026-10-10', 0],
  ['zz/gone', 1, 'Repo not listed', ['help wanted'], '2026-10-01', '2026-10-26', 0],
];
const keys = (l) => l.map((i) => `${i[0]}#${i[1]}`);
ok('quiet = no push in 183 days before the snapshot', !L.isQuiet(repoBy.get('c/cs336'), F) && L.isQuiet(repoBy.get('b/glove'), F));
ok('183 days is not quiet, 184 is', !L.isQuiet(mk('x', 1, '', '', '2026-04-26', 'a'), F) && L.isQuiet(mk('x', 1, '', '', '2026-04-25', 'a'), F));
ok('quiet is relative to the snapshot', !L.isQuiet(repoBy.get('a/dspy'), '2026-11-01') && L.isQuiet(repoBy.get('a/dspy'), '2027-06-01'));
ok('a repo with no push date is quiet', L.isQuiet(mk('x', 1, '', '', '', 'a'), F) && L.isQuiet(undefined, F));
eq('issues: the language filter applies', keys(L.filterIssues(iss, repoBy, kinds, { lang: 'C', quiet: true, fetched: F })), ['b/glove#2']);
{ // Same update day across repos whose name order disagrees with their number order.
  const tied = [['a/x', 1, 't', [], '2026-01-01', '2026-10-01', 0], ['B/y', 9, 't', [], '2026-01-01', '2026-10-01', 0], ['a/x', 3, 't', [], '2026-01-01', '2026-10-01', 0], ['c/z', 2, 't', [], '2026-01-01', '2026-10-02', 0]];
  eq('issues: same day, by repo (any case), then newest number', keys(L.sortIssues(tied)), ['c/z#2', 'a/x#3', 'a/x#1', 'B/y#9']);
}
eq('issues: newest update first, ties by repo then newest number, quiet repos and unlisted repos hidden',
  keys(L.sortIssues(L.filterIssues(iss, repoBy, kinds, { fetched: F }))), ['a/dspy#12', 'a/dspy#10', 'c/cs336#4']);
eq('issues: quiet repos included on request', keys(L.sortIssues(L.filterIssues(iss, repoBy, kinds, { quiet: true, fetched: F }))),
  ['b/glove#2', 'a/dspy#12', 'a/dspy#10', 'c/cs336#4']);
ok('issue sort does not mutate', iss[0][1] === 4);
eq('issues: kind filter reads the repo org', keys(L.filterIssues(iss, repoBy, kinds, { kind: 'course', fetched: F })), ['c/cs336#4']);
eq('issues: language filter reads the repo', keys(L.filterIssues(iss, repoBy, kinds, { lang: 'Python', q: 'typo', fetched: F })), ['c/cs336#4']);
eq('issues: org filter', keys(L.filterIssues(iss, repoBy, kinds, { org: 'a', fetched: F })), ['a/dspy#10', 'a/dspy#12']);
eq('issues: search title, labels and the repo, every word, accent-blind',
  keys(L.filterIssues(iss, repoBy, kinds, { q: 'cafe docs', fetched: F })), ['a/dspy#12']);
eq('issues: search reaches the repo description', keys(L.filterIssues(iss, repoBy, kinds, { q: 'prompting retry', fetched: F })), ['a/dspy#10']);
{ // "good first issue" only, not "help wanted": either spelling, any case, any position in the labels.
  const fl = (labels) => L.isFirstIssue(['a/x', 1, 't', labels, '', '', 0]);
  eq('first: the spellings the fetch searched for, any case', [fl(['good first issue']), fl(['Good First Issue']), fl(['good-first-issue']), fl(['bug', 'help wanted', 'good first issue'])], [true, true, true, true]);
  eq('first: help wanted, a lookalike, or no label is not', [fl(['help wanted']), fl(['good first issues']), fl(['not a good first issue']), fl([])], [false, false, false, false]);
  eq('issues: first keeps only first issues, and stacks with quiet', keys(L.filterIssues(iss, repoBy, kinds, { first: true, quiet: true, fetched: F })), ['c/cs336#4', 'b/glove#2', 'a/dspy#12']);
  eq('issues: first stacks with the org filter', keys(L.filterIssues(iss, repoBy, kinds, { first: true, org: 'a', fetched: F })), ['a/dspy#12']);
  eq('issues: first off keeps help wanted', keys(L.filterIssues(iss, repoBy, kinds, { first: false, org: 'a', fetched: F })), ['a/dspy#10', 'a/dspy#12']);
  eq('url: first is written as first=1 and read back', [L.encodeState({ view: 'issues', first: true }), L.decodeState('?view=issues&first=1', { langs: new Set(), orgs: new Set() }).first], ['?view=issues&first=1', true]);
  eq('url: first off is not written', L.encodeState({ view: 'issues', first: false }), '?view=issues');
}
eq('url state round-trips view and quiet', L.decodeState(L.encodeState({ view: 'issues', quiet: true, kind: 'lab', sort: 'stars' }), { langs: new Set(), orgs: new Set() }),
  { view: 'issues', quiet: true, first: false, kind: 'lab', lang: '', org: '', q: '', sort: 'stars' });
eq('default view is not written to the url', L.encodeState({ view: 'repos', quiet: false, sort: 'stars' }), '');
eq('a bad view falls back to repos', L.decodeState('?view=bogus', { langs: new Set(), orgs: new Set() }).view, 'repos');
const ctx = { langs: new Set(['Python']), orgs: new Set(['a']) };
eq('state encodes, defaults omitted', L.encodeState({ kind: 'lab', lang: 'Python', org: '', q: ' llm ', sort: 'stars' }), '?kind=lab&lang=Python&q=llm');
eq('state round-trips', L.decodeState(L.encodeState({ kind: 'course', lang: 'Python', org: 'a', q: 'x y', sort: 'new' }), ctx), { view: 'repos', quiet: false, first: false, kind: 'course', lang: 'Python', org: 'a', q: 'x y', sort: 'new' });
eq('unknown values fall back', L.decodeState('?kind=evil&lang=Cobol&org=zz&sort=bad&first=yes', ctx), { view: 'repos', quiet: false, first: false, kind: '', lang: '', org: '', q: '', sort: 'stars' });
{ // a link shared before the "Matlab"/"MATLAB" merge (2026-12-08) still lands on MATLAB
  const lc = { langs: new Set(['Python', 'MATLAB', 'WDL']), orgs: new Set() };
  eq('url: an old spelling of a language finds the menu entry', ['Matlab', 'wdl', 'MATLAB', 'python'].map((v) => L.decodeState('?lang=' + v, lc).lang), ['MATLAB', 'WDL', 'MATLAB', 'Python']);
  eq('url: an unknown or empty language still falls back', ['Cobol', '', 'MATLA'].map((v) => L.decodeState('?lang=' + v, lc).lang), ['', '', '']);
}

// --- the shipped data -------------------------------------------------------------------
const here = fileURLToPath(new URL('.', import.meta.url));
// The extract the shipped data is checked against. A staged copy in a session worktree
// sits behind a symlink to the main tree's .publish, and node resolves `here` through it,
// so '../data/' would be the main tree's extract, not the one this data was built from.
const raw_dir = process.env.SOG_RAW_DIR ? process.env.SOG_RAW_DIR.replace(/\/?$/, '/') : here + '../data/';
const D = JSON.parse(readFileSync(here + 'data/repos.json', 'utf8'));
{ // The page must route every "ago" (and issueWhen, which wraps two) through asOf; one call left on the bare snapshot date
  // brings back "pushed today" on 17-day-old data. The staged copy has app.js beside it too.
  let app = '';
  try { app = readFileSync(here + 'app.js', 'utf8'); } catch { /* no app.js: nothing to check */ }
  if (app) {
    const calls = [...app.matchAll(/\b(?:ago|issueWhen)\(([^()]*(?:\([^()]*\))?[^()]*)\)/g)].map((m) => m[1]);
    ok('app.js calls ago (or issueWhen, which calls it)', calls.length >= 3, `found ${calls.length}`);
    eq('every ago in app.js is measured asOf the visitor', calls.filter((c) => !/,\s*asOf\(/.test(c)), []);
    ok('app.js shows the stale note', /staleNote\(D\.fetched, TODAY\)/.test(app));
  }
}
const orgKind = new Map(D.orgs.map((o) => [o.login, o.kind]));
ok('thousands of repos', D.repos.length > 1500, D.repos.length);
ok('every repo meets the star floor', D.repos.every((r) => r[2] >= D.counts.min_stars));
ok('every repo has a known org of a known kind', D.repos.every((r) => orgKind.has(r[9]) && ['lab', 'course', 'club'].includes(orgKind.get(r[9]))));
ok('every repo belongs to the org in its name', D.repos.every((r) => r[0].split('/')[0].toLowerCase() === r[9].toLowerCase()));
ok('names are unique', new Set(D.repos.map((r) => r[0].toLowerCase())).size === D.repos.length);
ok('shipped order is by stars', D.repos.every((r, i) => i === 0 || D.repos[i - 1][2] >= r[2]));
ok('org stars add up', D.orgs.every((o) => o.stars === D.repos.filter((r) => r[9] === o.login).reduce((a, r) => a + r[2], 0)));
ok('dates are ISO days', D.repos.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r[5]) && /^\d{4}-\d{2}-\d{2}$/.test(r[6])));
// Positive controls: the ones a Stanford CS student would look for first.
const has = (n) => D.repos.some((r) => r[0].toLowerCase() === n);
ok('DSPy is there', has('stanfordnlp/dspy'));
ok('Stanford Alpaca is there (tatsu-lab, verified by hand)', has('tatsu-lab/stanford_alpaca'));
ok('CS336 is a course', orgKind.get('stanford-cs336') === 'course');
ok('the HIVDB team is not a club', orgKind.get('hivdb') === 'lab');
ok('TreeHacks is a club', orgKind.get('TreeHacks') === 'club');
ok('Google PAIR is not here', !orgKind.has('PAIR-code'));
ok('the new-this-year view is not empty', D.repos.some((r) => L.isNew(r, D.fetched)));

// Open first issues: in a listed, unarchived repo, newest update first, and never one
// that the raw extract says is already assigned (checked where the extract exists,
// i.e. in the working tree, not in the staged copy).
const shownBy = new Map(D.repos.map((r) => [r[0], r]));
ok('there are open first issues', D.issues.length > 50, D.issues.length);
ok('the default issue view is not empty', L.filterIssues(D.issues, shownBy, orgKind, { fetched: D.issues_fetched }).length > 20);
// Each issue is here for a label, and the cut to four labels must not drop it: legion#1352's
// "good first issue" was its fifth, so the first-issue filter hid it (2026-12-07).
eq('every shipped issue still carries the label it was fetched for',
  D.issues.filter((i) => !i[L.I.LABELS].some((x) => /^(good[- ]first[- ]issue|help wanted)$/i.test(x))).map((i) => `${i[0]}#${i[1]}`).slice(0, 5), []);
{ const all = L.filterIssues(D.issues, shownBy, orgKind, { fetched: D.issues_fetched }).length;
  const first = L.filterIssues(D.issues, shownBy, orgKind, { fetched: D.issues_fetched, first: true }).length;
  ok('the first-issue view is not empty, and is a real cut of the default one', first > 20 && first < all, `${first} of ${all}`); }
ok('every issue is in a listed, unarchived repo', D.issues.every((i) => shownBy.has(i[0]) && !shownBy.get(i[0])[7]));
ok('issues ship newest update first', D.issues.every((i, k) => k === 0 || D.issues[k - 1][5] >= i[5]));
// Every adjacent pair of the whole shipped list, sorted, must be in the documented order:
// a comparator that skips a tiebreak can still pass a four-row fixture by luck of the sort.
const ordered = (l, keyFns) => l.every((x, k) => { if (!k) return true; for (const f of keyFns) { const c = f(l[k - 1], x); if (c) return c < 0; } return true; });
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
ok('shipped: active is pushed, then stars, then name, pair by pair', ordered(L.sortRepos(D.repos, 'active'),
  [(a, b) => cmp(b[L.R.PUSHED], a[L.R.PUSHED]), (a, b) => b[L.R.STARS] - a[L.R.STARS], (a, b) => cmp(a[0].toLowerCase(), b[0].toLowerCase())]));
ok('shipped: stars, then name, pair by pair', ordered(L.sortRepos(D.repos, 'stars'), [(a, b) => b[L.R.STARS] - a[L.R.STARS], (a, b) => cmp(a[0].toLowerCase(), b[0].toLowerCase())]));
ok('shipped: issues are updated, then repo, then newest number, pair by pair', ordered(L.sortIssues(D.issues),
  [(a, b) => cmp(b[L.I.UPDATED], a[L.I.UPDATED]), (a, b) => cmp(a[0].toLowerCase(), b[0].toLowerCase()), (a, b) => b[L.I.NUM] - a[L.I.NUM]]));
ok('issue keys are unique', new Set(D.issues.map((i) => `${i[0]}#${i[1]}`)).size === D.issues.length);
ok('issue dates are ISO days', D.issues.every((i) => /^\d{4}-\d{2}-\d{2}$/.test(i[4]) && /^\d{4}-\d{2}-\d{2}$/.test(i[5])));
ok('issue count is what the counts say', D.counts.issues === D.issues.length);
let raw = null;
try { raw = JSON.parse(readFileSync(raw_dir + 'issues.raw.json', 'utf8')); } catch { /* staged copy: no extract */ }
if (raw) {
  const assigned = new Set(raw.items.filter((i) => i.assignees).map((i) => `${i.repo.toLowerCase()}#${i.number}`));
  ok('the extract has assigned issues to drop (positive control)', assigned.size > 0);
  ok('no assigned issue ships', D.issues.every((i) => !assigned.has(`${i[0].toLowerCase()}#${i[1]}`)));
  // Read through the page's own column map, each shipped issue says what GitHub said.
  const byKey = new Map(raw.items.map((i) => [`${i.repo}#${i.number}`, i]));
  const off = D.issues.filter((i) => { const g = byKey.get(`${i[L.I.REPO]}#${i[L.I.NUM]}`);
    // build.py trims titles and keeps four labels, the ones the fetch searched for first; the
    // rest it passes through as GitHub wrote it.
    const lb = i[L.I.LABELS], pick = (x) => /^(good[- ]first[- ]issue|help wanted)$/i.test(x);
    return !g || g.title.trim() !== i[L.I.TITLE] || lb.length !== Math.min(4, g.labels.length) || !lb.every((x) => g.labels.includes(x))
      || !g.labels.filter(pick).every((x) => lb.includes(x)) || g.created_at.slice(0, 10) !== i[L.I.CREATED]
      || g.updated_at.slice(0, 10) !== i[L.I.UPDATED] || g.comments !== i[L.I.COMMENTS]; });
  eq('every issue row matches GitHub\'s, column for column', off.map((i) => `${i[0]}#${i[1]}`).slice(0, 5), []);
}
// A tapped topic tag searches its words: the tagged repo and the one that only says it.
{
  eq('topic query drops hyphens', L.topicQuery('deep-learning'), 'deep learning');
  const tr = [mk('a/tagged', 50, 'Python', '', '', 'a', 'Models', ['deep-learning']), mk('b/said', 40, 'Python', '', '', 'b', 'A deep learning toolkit'), mk('c/neither', 30, 'Python', '', '', 'c', 'Deep sea learning lab notes')];
  eq('topic tap finds tagged and described repos', names(L.filterRepos(tr.slice(0, 2), kinds, { q: L.topicQuery('deep-learning'), fetched: F })), ['a/tagged', 'b/said']);
  eq('topic query is a search, not a filter', names(L.filterRepos(tr, kinds, { q: L.topicQuery('deep-learning'), fetched: F })).length, 3);
  // Against the shipped data: every shown tag, tapped, finds at least its own repo.
  const miss = D.repos.filter((r) => r[L.R.TOPICS].slice(0, 3).some((t) => !L.filterRepos([r], kinds, { q: L.topicQuery(t), fetched: D.fetched }).length));
  eq('every shown tag finds its own repo', miss.map((r) => r[0]).slice(0, 5), []);
}
let gh = null;
try { gh = JSON.parse(readFileSync(raw_dir + 'github.raw.json', 'utf8')); } catch { /* staged copy: no extract */ }
if (gh) {
  // The same for repos, against GitHub's API records (fetch.py, data/github.raw.json).
  const byName = new Map(gh.repos.map((r) => [r.full_name, r]));
  const off = D.repos.filter((r) => { const g = byName.get(r[L.R.NAME]);
    return !g || g.stargazers_count !== r[L.R.STARS] || g.forks_count !== r[L.R.FORKS] || (g.language || '').toLowerCase() !== (r[L.R.LANG] || '').toLowerCase()
      || g.created_at.slice(0, 10) !== r[L.R.CREATED] || g.pushed_at.slice(0, 10) !== r[L.R.PUSHED] || !!g.archived !== !!r[L.R.ARCHIVED]
      // topics are cut to four, descriptions shortened, orgs and languages canonically cased by build.py
      || !r[L.R.TOPICS].every((x, k) => g.topics[k] === x) || g.org.toLowerCase() !== r[L.R.ORG].toLowerCase(); });
  eq('every repo row matches GitHub\'s, column for column', off.map((r) => r[0]).slice(0, 5), []);
}
// One language, one spelling (2026-12-08). GitHub's repo record keeps the name its detector
// used when it last ran, so "Matlab" and "MATLAB" were two menu entries and either one hid
// the other's repos (17 of 77). build.py takes the spelling of the most recently pushed repo.
{
  const folds = new Map();
  for (const l of D.languages) folds.set(l.toLowerCase(), [...(folds.get(l.toLowerCase()) || []), l]);
  eq('no two menu languages differ only by case', [...folds.values()].filter((v) => v.length > 1), []);
  const menu = new Set(D.languages);
  eq('every repo\'s language is a menu entry, spelled the same', D.repos.filter((r) => r[L.R.LANG] && !menu.has(r[L.R.LANG])).map((r) => r[0]).slice(0, 5), []);
  if (gh) {
    const spelled = new Set(gh.repos.filter((r) => r.language).map((r) => r.language));
    ok('the extract does hold a language in two spellings (positive control)', spelled.has('Matlab') && spelled.has('MATLAB'));
    eq('the MATLAB filter finds the repos GitHub still calls "Matlab"', ['cvxgrp/proximal', 'CovertLab/WholeCell'].map((n) => L.filterRepos(D.repos, orgKind, { lang: 'MATLAB', fetched: D.fetched }).some((r) => r[0] === n)), [true, true]);
    eq('the current names win: MATLAB, WDL, Fortran', ['matlab', 'wdl', 'fortran'].map((k) => D.languages.find((l) => l.toLowerCase() === k)), ['MATLAB', 'WDL', 'Fortran']);
  }
}

// --- stem's two length guards, and topicQuery -----------------------------------------
// Added 2026-11-19. mutwatch had 9 survivors here, two of them marked DIFFERS (the equiv
// sweep can tell them apart, so they were real gaps, not equivalents), and named asOf,
// staleNote and topicQuery as never reached by the sweep at all. The existing cases all
// used words comfortably inside each guard, so no length boundary was ever exercised.

// kills L29 `w.length > 4` -> `>= 4`: a four-letter -ies word is NOT cut to its stem,
// it falls through to the plain -s rule ('ties' -> 'tie', never 't')
eq('stem leaves a four-letter -ies word to the -s rule', L.stem('ties'), 'tie');
// kills L29 `4 -> 5`, `slice(0, -3)` -> `slice(1, -3)` and -> `slice(0, -4)`
eq('stem cuts -ies from a five-letter word', L.stem('flies'), 'fl');
// kills L30 `w.length >= 4` -> `> 4` and `4 -> 5`: four letters is exactly long enough
eq('stem cuts the -s of a four-letter plural', L.stem('apps'), 'app');
eq('stem leaves a three-letter -s word whole', L.stem('ops'), 'ops');
eq('stem leaves the -ss, -us and -is words that only look plural',
   [L.stem('class'), L.stem('corpus'), L.stem('analysis')], ['class', 'corpus', 'analysis']);
eq('stem leaves the WHOLE words, where the cut would change the meaning',
   [L.stem('news'), L.stem('series'), L.stem('lens')], ['news', 'series', 'lens']);

eq('topicQuery turns hyphens and underscores into spaces', L.topicQuery('deep-learning'), 'deep learning');
// kills L38 `topic ?? ''` -> `topic || ''`: 0 is a topic, not an absent one
eq('topicQuery keeps a falsy-but-present topic', L.topicQuery(0), '0');
eq('topicQuery of an absent topic is empty', [L.topicQuery(null), L.topicQuery(undefined)], ['', '']);
// kills L38 `.slice(0, 80)` -> `.slice(0, 81)`
eq('topicQuery is capped at 80 characters', L.topicQuery('a'.repeat(100)).length, 80);
// Every regex above and in fold()/stem()/cut() was only ever given one well-formed
// occurrence, so no /g, no ^ and no $ in any of them was observed. One input per flag.
eq('fold strips every accent, not just the first', L.fold('Café Crédit'), 'cafe credit');
eq('topicQuery replaces every separator run', L.topicQuery('deep_learning-ai'), 'deep learning ai');
// "buses" ends in "es", not in ss/us/is -- the guard is anchored, and unanchored the "us"
// inside the word would protect it.
eq('stem: ss/us/is only protects a word that ENDS in one', L.stem('buses'), 'buse');
// cut() refuses a word that is not wholly [a-z0-9]: one with a hyphen or a dot is a repo
// name fragment, not a word to root. Both ends of that guard matter.
eq('root: a leading non-letter is not a word', L.root('-parser'), '');
eq('root: a non-letter anywhere is not a word', L.root('data-parser'), '');
// The undone double must be AT THE END of the cut root: "follower" -> "follow" keeps its
// "ll", which an unanchored check would read as a doubled consonant and shorten to "follo".
eq('root: only a doubled consonant at the END is undone', L.root('follower'), 'follow');

eq('asOf moves the clock forward to the visitor’s today', L.asOf('2026-10-26', '2026-11-12'), '2026-11-12');
eq('asOf never runs earlier than the snapshot', L.asOf('2026-11-12', '2026-10-26'), '2026-11-12');
eq('asOf with no today is the snapshot', L.asOf('2026-11-12', ''), '2026-11-12');
eq('staleNote is silent on the snapshot day and the day after',
   [L.staleNote('2026-11-12', '2026-11-12'), L.staleNote('2026-11-12', '2026-11-13')], ['', '']);
ok('staleNote speaks once the snapshot is two days old',
   L.staleNote('2026-11-12', '2026-11-14').startsWith('Data from 2026-11-12, '), L.staleNote('2026-11-12', '2026-11-14'));

// --- Rising: stars gained since an earlier fetch (added 2026-11-22) ---------------------
{
  const g = (name, stars, gain) => [...mk(name, stars, 'Python', '2020-01-01', '2026-10-01', 'a'), gain];
  // misordered on purpose, and name order is not star order among the ties; three ties on gain (broken by stars, then by name) and one unknown
  const rs = [g('a/small', 50, 5), g('c/tie', 2000, 40), g('a/unknown', 99999, null), g('b/top', 100, 300),
    g('b/tie', 900, 40), g('a/tie', 900, 40), g('a/lost', 70, -3)];
  eq('rising: gain desc, then stars, then name', names(L.sortRepos(L.filterRepos(rs, kinds, { sort: 'rising', fetched: F }), 'rising')),
    ['b/top', 'c/tie', 'a/tie', 'b/tie', 'a/small', 'a/lost']);
  ok('rising leaves out a repo whose gain is unknown', !L.filterRepos(rs, kinds, { sort: 'rising', fetched: F }).some((r) => r[0] === 'a/unknown'));
  ok('other sorts keep it', L.filterRepos(rs, kinds, { sort: 'stars', fetched: F }).length === rs.length);
  eq('unrankedNote', [L.unrankedNote(0, '2026-11-12'), L.unrankedNote(1, '2026-11-12'), L.unrankedNote(1565, '2026-11-12'), L.unrankedNote(undefined, 'x')],
    ['', '1 not ranked: no star count from 2026-11-12 to compare', '1,565 not ranked: no star count from 2026-11-12 to compare', '']);
  eq('fmtGain', [L.fmtGain(1234), L.fmtGain(37), L.fmtGain(0), L.fmtGain(-4), L.fmtGain(null)], ['+1.2k', '+37', '0', '−4', '']);
  eq('rising round-trips the url', L.decodeState(L.encodeState({ sort: 'rising' }), { langs: new Set(), orgs: new Set() }).sort, 'rising');
}
{ // The shipped gains, recomputed from the snapshot history build.py read.
  let hist = null;
  try { hist = JSON.parse(readFileSync(raw_dir + 'stars.history.json', 'utf8')); } catch { /* staged copy: no history */ }
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  ok('every row has a gain column', D.repos.every((r) => r.length === 11 && (r[L.R.GAIN] === null || Number.isInteger(r[L.R.GAIN]))));
  if (hist) {
    ok('history holds this fetch', D.fetched in hist);
    const back = Object.keys(hist).filter((d) => days(d, D.fetched) >= 7);
    const want = back.sort((a, b) => Math.abs(days(a, D.fetched) - 30) - Math.abs(days(b, D.fetched) - 30) || (a < b ? -1 : 1))[0] ?? null;
    eq('gains are measured from the fetch nearest a month back, at least a week', D.gain_since, want);
  }
  if (hist && D.gain_since) {
    const base = hist[D.gain_since];
    const off = D.repos.filter((r) => { const b = base[r[0].toLowerCase()];
      const exp = b !== undefined ? r[L.R.STARS] - b : r[L.R.CREATED] > D.gain_since ? r[L.R.STARS] : null;
      return exp !== r[L.R.GAIN]; });
    eq('every shipped gain is stars now minus stars then', off.map((r) => `${r[0]} ${r[L.R.GAIN]}`).slice(0, 5), []);
    const known = D.repos.filter((r) => r[L.R.GAIN] !== null);
    // An org the baseline fetch never saw (found later, as the 48 the repo-search pass added on
    // 2026-12-05) has no earlier counts, so its repos' gains are unknown -- and only those.
    const baseOrgs = new Set(Object.keys(base).map((k) => k.split('/')[0]));
    const seen = D.repos.filter((r) => baseOrgs.has(r[0].split('/')[0].toLowerCase()));
    eq('a gain is unknown only for an org the baseline never saw', D.repos.filter((r) => r[L.R.GAIN] === null && seen.includes(r)).map((r) => r[0]).slice(0, 5), []);
    ok('most repos of orgs the baseline saw have a known gain (positive control)', seen.filter((r) => r[L.R.GAIN] !== null).length > seen.length * 0.9 && seen.length > D.repos.length * 0.5, `${seen.filter((r) => r[L.R.GAIN] !== null).length}/${seen.length} of ${D.repos.length}`);
    // The Rising status line accounts for every repo the stars view shows: ranked + not ranked.
    for (const org of ['', 'real-stanford', 'stanfordnlp']) {
      const all = L.filterRepos(D.repos, orgKind, { org, sort: 'stars', fetched: D.fetched }).length;
      const ranked = L.filterRepos(D.repos, orgKind, { org, sort: 'rising', fetched: D.fetched }).length;
      const unknown = D.repos.filter((r) => (!org || r[L.R.ORG] === org) && r[L.R.GAIN] === null).length;
      eq(`rising leaves out exactly the unknown gains (${org || 'all'})`, all - ranked, unknown);
    }
    ok('a newly found org is wholly unranked, so its Rising view needs the note', L.filterRepos(D.repos, orgKind, { org: 'real-stanford', sort: 'rising', fetched: D.fetched }).length === 0
      && L.filterRepos(D.repos, orgKind, { org: 'real-stanford', fetched: D.fetched }).length > 0);
    ok('the rising view is not empty and its top gained stars', (L.sortRepos(L.filterRepos(D.repos, orgKind, { sort: 'rising', fetched: D.fetched }), 'rising')[0] ?? [])[L.R.GAIN] > 0);
    ok('shipped: rising is gain, then stars, then name, pair by pair', ordered(L.sortRepos(known, 'rising'),
      [(a, b) => b[L.R.GAIN] - a[L.R.GAIN], (a, b) => b[L.R.STARS] - a[L.R.STARS], (a, b) => cmp(a[0].toLowerCase(), b[0].toLowerCase())]));
  }
}

{ // The empty state's ways out: each relaxes one setting, its number is what tapping it shows.
  const count = (st) => L.filterRepos(repos, kinds, { ...st, fetched: F }).length;
  const st = { org: 'a', lang: 'C', kind: 'lab', q: 'nlp vectors', sort: 'stars' };
  eq('loosen: nothing matches the fixture state', count(st), 0);
  const ways = L.loosenings(st, count);
  // only dropping the group reaches b/glove (C, lab, "nlp" + "vectors")
  eq('loosen: only ways that show something, most first', ways.map((c) => [c.what, c.n]), [['org', 1]]);
  ok('loosen: every number is what its patch shows', ways.every((c) => c.n === count({ ...st, ...c.patch })));
  const st2 = { lang: 'Python', q: 'word vectors' };
  const w2 = L.loosenings(st2, count);
  eq('loosen: dropping a filter beats dropping a word', w2.map((c) => [c.what, c.word ?? '', c.n]), [['lang', '', 1]]);
  const st3 = { q: 'cafe nlp lectures' };
  eq('loosen: no single dropped word rescues three disjoint ones', L.loosenings(st3, count).map((c) => c.patch.q), []);
  const st4 = { q: 'python julia' };
  eq('loosen: one word dropped names the word it drops', L.loosenings(st4, count).map((c) => [c.word, c.patch.q, c.n]), [['python', 'julia', 1], ['julia', 'python', 3]].sort((a, b) => b[2] - a[2]));
  eq('loosen: one search word offers clearing it', L.loosenings({ q: 'zzz', kind: 'club' }, count).map((c) => [c.what, c.word, c.patch, c.n]), [['q', 'zzz', { q: '' }, 1]]);
  eq('loosen: a repeated word is offered once', L.loosenings({ q: 'nlp nlp', lang: 'Julia' }, count).map((c) => [c.what, c.n]), [['lang', 1], ['q', 1]]);
  eq('loosen: the new window widens to every repo by stars', L.loosenings({ sort: 'new', lang: 'Julia' }, count).map((c) => [c.what, c.patch, c.n]), [['lang', {lang: ''}, 2], ['sort', { sort: 'stars' }, 1]]);
  const many = L.loosenings({ org: 'd', lang: 'Python', kind: 'course', q: 'a b' }, () => 5);
  eq('loosen: at most four, in a fixed order on a tie', many.map((c) => c.what), ['org', 'lang', 'kind', 'word']);
  eq('loosen: nothing set offers nothing', L.loosenings({}, () => 9), []);
  const iss = L.loosenings({ view: 'issues', sort: 'new' }, () => 2);
  eq('loosen: issues ignore sort but offer quiet repos', iss.map((c) => c.what), ['quiet']);
  // Only `what` was checked here, so a patch of `{ quiet: false }` -- a way out that changes
  // nothing -- passed. Against a count that answers to quiet it does not just mis-patch: the
  // way out disappears, because its own number comes back 0 and it is filtered (2026-12-02).
  const quietCount = (st) => (st.quiet ? 4 : 0);
  eq('loosen: the quiet way out patches quiet true, and its number is what that shows',
    L.loosenings({ view: 'issues' }, quietCount).map((c) => [c.what, c.patch, c.n]), [['quiet', { quiet: true }, 4]]);
  // Filtered to first issues and empty: the way out lets help wanted back in, patching first OFF.
  const firstCount = (st) => (st.first ? 0 : 3) + (st.quiet ? 4 : 0);
  eq('loosen: first offers including help wanted, with what that shows',
    L.loosenings({ view: 'issues', first: true, quiet: true }, firstCount).map((c) => [c.what, c.patch, c.n]), [['first', { first: false }, 7]]);
  eq('loosen: first is not offered when it is off, nor on the repos view',
    [L.loosenings({ view: 'issues', quiet: true }, () => 5).map((c) => c.what), L.loosenings({ view: 'repos', first: true }, () => 5).map((c) => c.what)], [[], []]);
}

{ // The website after check_sites.py visited it (2026-12-04): a lapsed domain must not be a link.
  const S = (b, c, d) => L.siteLink(b, c, d);
  eq('visited: no check is the plain link', S('nlp.stanford.edu'), { href: 'https://nlp.stanford.edu/', label: 'nlp.stanford.edu', note: null });
  eq('visited: an ok verdict is the plain link', S('nlp.stanford.edu', { v: 'ok' }, '2026-12-04').note, null);
  eq('visited: elsewhere drops the link and names where it goes',
    S('http://www.stanfordacm.com', { v: 'elsewhere', why: 'an unrelated page', to: 'abadi126ori.com' }, '2026-12-04'),
    { href: null, label: 'www.stanfordacm.com', note: "now forwards to abadi126ori.com, which is not this group's (checked 2026-12-04)" });
  eq('visited: elsewhere with no host still drops the link', S('x.stanford.edu', { v: 'elsewhere' }, null)?.href, null);
  eq('visited: gone keeps the link and says why, with the date',
    S('fanlab.stanford.edu', { v: 'gone', why: 'no such address' }, '2026-12-04'),
    { href: 'https://fanlab.stanford.edu/', label: 'fanlab.stanford.edu', note: 'did not load on 2026-12-04: no such address' });
  eq('visited: gone with no date says no date', S('fanlab.stanford.edu', { v: 'gone', why: 'page not found' }, null).note, 'did not load: page not found');
  eq('visited: a verdict cannot make a link out of an email address', S('m3nt@hotmail.com', { v: 'gone' }, '2026-12-04'), null);
  ok('shipped: the check date is a date', /^\d{4}-\d{2}-\d{2}$/.test(D.sites_checked ?? ''), D.sites_checked);
  const acm = D.orgs.find((o) => o.login === 'StanfordACM');
  eq('shipped: StanfordACM no longer links to its lapsed domain', acm && L.siteLink(acm.site, acm.site_check, D.sites_checked)?.href, null);
  const checks = D.orgs.filter((o) => o.site_check);
  eq('shipped: only verdicts the page acts on ship', checks.filter((o) => !['gone', 'elsewhere'].includes(o.site_check.v)).map((o) => o.login), []);
  ok('shipped: a check rides only on an org that lists a website', checks.every((o) => L.orgSite(o.site)), checks.filter((o) => !L.orgSite(o.site)).map((o) => o.login));
  ok('shipped: most websites passed their visit', checks.length >= 1 && checks.length <= 25, checks.length);
  eq('shipped: stanfordnlp is still a plain link', L.siteLink(D.orgs.find((o) => o.login === 'stanfordnlp')?.site, D.orgs.find((o) => o.login === 'stanfordnlp')?.site_check, D.sites_checked)?.note, null);
}

{ // The org panel's website link: the profile field is free text (2026-12-02).
  const site = (b) => { const x = L.orgSite(b); return x && [x.href, x.label]; };
  eq('site: a bare host gets https', site('nlp.stanford.edu'), ['https://nlp.stanford.edu/', 'nlp.stanford.edu']);
  eq('site: a path is kept, a trailing slash dropped from the label', site(' www.stanford.edu/~boyd/ '), ['https://www.stanford.edu/~boyd/', 'www.stanford.edu/~boyd']);
  eq('site: http stays http', site('http://cs231n.stanford.edu'), ['http://cs231n.stanford.edu/', 'cs231n.stanford.edu']);
  eq('site: an email address is not a link to its mail host', site('m3nt@hotmail.com'), null);
  eq('site: no javascript: links', site('javascript:alert(1)'), null);
  // A bare 'javascript:alert(1)' has no host, so the dotted-host rule alone refused it and a
  // dropped protocol check still passed; this one has a host, and only the protocol check stops it.
  eq('site: no javascript: links even with a dotted host', site('javascript://x.stanford.edu/%0aalert(1)'), null);
  // Both ends of the scheme tests are load-bearing. The "does it already have a scheme"
  // probe is anchored, so a host starting with a digit gets https:// like any other bare
  // host instead of being read as a scheme and thrown out...
  eq('site: a host starting with a digit is still a bare host',
     site('1lab.stanford.edu:8080'), ['https://1lab.stanford.edu:8080/', '1lab.stanford.edu:8080']);
  // ...and the protocol test is anchored too, so a scheme that merely ENDS in "http" is not
  // http. Unanchored, "xhttp://x.stanford.edu" passes every other check and links out.
  eq('site: a scheme ending in http is not http', site('xhttp://lab.stanford.edu'), null);
  eq('site: no ftp links', site('ftp://files.stanford.edu'), null);
  eq('site: no mailto: links', site('mailto:a@stanford.edu'), null);
  eq('site: words after the address are not part of the link', site('cs.stanford.edu/people (old site)'), null);
  eq('site: a number is not a host', [site(0), site(127.1)], [null, null]);
  eq('site: empty, spaced or dotless is nothing', [site(''), site(null), site('Stanford University'), site('localhost')], [null, null, null, null]);
  const withSite = D.orgs.filter((o) => o.site);
  ok('shipped orgs carry their website', withSite.length >= 100, withSite.length);
  ok('shipped orgs carry their description', D.orgs.filter((o) => o.desc).length >= 80);
  ok('stanfordnlp links to nlp.stanford.edu', L.orgSite(D.orgs.find((o) => o.login === 'stanfordnlp')?.site)?.label === 'nlp.stanford.edu');
  eq('every shipped website that links is http(s) with a dotted host', withSite.map((o) => L.orgSite(o.site)).filter((x) => x && !/^https?:\/\/[^/@\s]+\.[^/@\s]+/.test(x.href)), []);
  ok('nearly every shipped website links', withSite.filter((o) => L.orgSite(o.site)).length >= withSite.length - 3, `${withSite.filter((o) => !L.orgSite(o.site)).map((o) => o.site)}`);
  // The label is host + path + search, and each of those three was unpinned (hand-mutated
  // 2026-12-02, after the equivalence sweep was extended to reach this function). bin/mutwatch
  // cannot find these: swapping `u.host` for `u.hostname` or dropping `u.search` is not in its
  // operator set, so only a test says so. A port belongs in the label, a query belongs in the
  // label, and a fragment belongs in the href but NOT in the label.
  eq('site: a port is kept in the label', site('https://cs.stanford.edu:8443/x'), ['https://cs.stanford.edu:8443/x', 'cs.stanford.edu:8443/x']);
  eq('site: a default port is dropped by URL, from both', site('http://cs.stanford.edu:80/x'), ['http://cs.stanford.edu/x', 'cs.stanford.edu/x']);
  eq('site: a query is kept in the label', site('cs.stanford.edu/s?q=1'), ['https://cs.stanford.edu/s?q=1', 'cs.stanford.edu/s?q=1']);
  eq('site: a fragment is kept in the link but not the label', site('cs.stanford.edu/p#frag'), ['https://cs.stanford.edu/p#frag', 'cs.stanford.edu/p']);
  // The scheme test is deliberately case-insensitive and allows the digits, +, . and - that
  // RFC 3986 allows. Without the /i an uppercase address would be read as a bare host and
  // refused; with a bare [a-z]+ an odd-but-legal scheme would be too, and 'a+b.c-d:x' would
  // be glued behind https:// and pass as a dotted host instead of being refused as a scheme.
  eq('site: an uppercase scheme is a scheme', site('HTTP://CS.STANFORD.EDU/A'), ['http://cs.stanford.edu/A', 'cs.stanford.edu/A']);
  eq('site: an odd but legal scheme is refused, not read as a host', site('a+b.c-d:x.stanford.edu'), null);
  eq('site: host:port with no scheme reads as a scheme, and is refused', site('cs.stanford.edu:8443/x'), null);
}

{ // Stale issues: untouched for more than 365 days before the snapshot, and the divider index.
  const is = (c, u) => ['a/x', 1, 't', [], c, u, 0];
  ok('stale: 365 days untouched is not stale, 366 is', !L.isStaleIssue(is('2025-01-01', '2025-10-26'), F) && L.isStaleIssue(is('2025-01-01', '2025-10-25'), F));
  ok('stale: relative to the snapshot, not today', !L.isStaleIssue(is('2024-01-01', '2025-06-01'), '2026-01-01') && L.isStaleIssue(is('2024-01-01', '2025-06-01'), '2026-12-01'));
  ok('stale: no update date is stale', L.isStaleIssue(is('2025-01-01', ''), F));
  // four, sorted the way the page sorts them: fresh, fresh, stale, stale
  const four = L.sortIssues([is('2023-01-01', '2024-03-01'), is('2026-01-01', '2026-10-01'), is('2020-01-01', '2022-01-01'), is('2025-01-01', '2026-02-01')]);
  eq('staleFrom: index of the first stale issue in the sorted list', L.staleFrom(four, F), 2);
  eq('staleFrom: -1 when none is stale', L.staleFrom(four.slice(0, 2), F), -1);
  eq('staleFrom: 0 when all are', L.staleFrom(four.slice(2), F), 0);
  eq('when: opened and updated both shown', L.issueWhen(is('2024-01-09', '2026-03-10'), '2026-12-01'), 'opened 3 years ago · updated 9 months ago');
  eq('when: one clause when they read the same', L.issueWhen(is('2026-10-22', '2026-10-22'), '2026-12-01'), 'opened 40 days ago');
  eq('when: same ago text from different days is one clause', L.issueWhen(is('2026-11-29', '2026-11-30'), '2026-12-29'), 'opened 30 days ago · updated 29 days ago');
  eq('when: missing update date', L.issueWhen(is('2026-10-22', ''), '2026-12-01'), 'opened 40 days ago');
  // shipped: the divider must split the default list into fresh-then-stale, never interleaved.
  const rb = new Map(D.repos.map((r) => [r[0], r])), ok2 = new Map(D.orgs.map((o) => [o.login, o.kind]));
  const shown = L.sortIssues(L.filterIssues(D.issues, rb, ok2, { fetched: D.issues_fetched }));
  const k = L.staleFrom(shown, D.issues_fetched);
  ok('shipped: every issue after the divider is stale, none before it', k >= 0 && shown.every((i, j) => L.isStaleIssue(i, D.issues_fetched) === (j >= k)), `k=${k}`);
}

// GitHub's inline markup, drawn as GitHub draws it (2026-12-10). codeSpans splits on
// paired backticks only; build.py turns :shortcode: into the emoji.
eq('code: one span mid-title', L.codeSpans('`gettid` should be wrapped'), [['gettid', true], [' should be wrapped', false]]);
eq('code: two spans, text between and after', L.codeSpans('a `b` c `d` e'), [['a ', false], ['b', true], [' c ', false], ['d', true], [' e', false]]);
eq('code: a lone backtick stays text', L.codeSpans("it's `odd"), [["it's `odd", false]]);
eq('code: the third backtick of three stays text', L.codeSpans('`x` and `y'), [['x', true], [' and `y', false]]);
eq('code: an empty or blank pair is not code', L.codeSpans('a `` b ` ` c'), [['a `` b ` ` c', false]]);
eq('code: inner spaces are kept', L.codeSpans('`invest --version`'), [['invest --version', true]]);
// Padding INSIDE a span, which is what told the two `[^`]* -> [`]*` survivors from the
// original (bin/mutate grew regex operators 2026-12-11; before that L105 generated no
// mutants at all). Each kills one side: the first `[^`]*` is the only thing that lets a
// span open on whitespace, the third is the only thing that lets one close on it. A pair
// that is ONLY whitespace is still not code -- that is the `a `` b ` ` c` case above.
eq('code: a span may open with a space and keeps it', L.codeSpans('` a`'), [[' a', true]]);
eq('code: a span may close with a space and keeps it', L.codeSpans('`a `'), [['a ', true]]);
eq('code: no backticks, one text piece', L.codeSpans('plain'), [['plain', false]]);
eq('code: empty string, no pieces', L.codeSpans(''), []);
eq('code: the pieces rejoin to the text minus the paired ticks', L.codeSpans('x `a` y `b').map(([t, c]) => c ? `\`${t}\`` : t).join(''), 'x `a` y `b');
let appSrc = '';
try { appSrc = readFileSync(here + 'app.js', 'utf8'); } catch { /* no app.js: nothing to check */ }
if (appSrc) ok('app: descriptions and issue titles go through codeSpans', (appSrc.match(/withCode\(/g) || []).length >= 3 && /withCode\(d, r\[R\.DESC\]\)/.test(appSrc) && /withCode\(a, i\[I\.TITLE\]\)/.test(appSrc));
if (appSrc) ok('app: withCode builds nodes, never HTML', /function withCode[\s\S]*?\n}/.test(appSrc) && !/innerHTML|insertAdjacentHTML/.test(appSrc.match(/function withCode[\s\S]*?\n}/)[0]) && /c\.textContent = s/.test(appSrc));
{
  const shipped = [...D.repos.map((r) => r[1]), ...D.issues.map((i) => i[2]), ...D.orgs.map((o) => o.desc || '')];
  ok('shipped: backticked text exists for codeSpans to draw (positive control)', shipped.some((s) => L.codeSpans(s).some(([, c]) => c)));
  let emoji = null;
  try { emoji = JSON.parse(readFileSync(raw_dir + 'emoji.json', 'utf8')); } catch { /* staged copy: no map */ }
  if (emoji) {
    ok('emoji map: the names seen raw on 2026-12-10 are in it', ['shrimp', 'evergreen_tree', 'building_construction', 'performing_arts'].every((k) => emoji[k]));
    const raw_left = shipped.filter((s) => [...s.matchAll(/(?<![\w:]):([a-z0-9_+-]+):(?![\w:])/g)].some((m) => emoji[m[1]]));
    eq('shipped: no :shortcode: GitHub would draw as an emoji is left raw', raw_left, []);
    ok('shipped: the four emoji descriptions now start with the emoji', ['🦐 Electromagnetic', '🌲 A tool for converting PDF', '🎭 Coupled-mode'].every((p) => D.repos.some((r) => r[1].startsWith(p))));
  }
}

console.log(`${fail ? 'FAILED' : 'ok'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
