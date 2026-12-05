"""Selection of the GC judgments of a tracks set (v6~): CDSS answer × combination blocks, cells × clinical complexity, per Part
(tools/select_gc_items.py).

The rule is in the manifest, "gc": {"sampling": {...}}:
  seed          fixed string; the same sources and expert ratings always give the same selection
  phases        Phases a judgment may come from (v6: 3, 4, 5)
  eligible      "all" (every judgment of those Phases; a quote the report marks as not found stays in and is flagged on screen)
                or "full_refs" (as tools/select_gc_items.py)
  complexity    expert ratings file (cases/expert/gc_complexity.json): per patient × rubric element, overall_final 1–5 =
                how demanding the element is for a diabetes specialist to judge for this patient (two independent expert passes
                blind to every AI output, disagreements adjudicated)
  tiers         {"high": 3.5, "mid": 2.5}: high = overall_final >= 3.5, mid >= 2.5, low below
  per_block     judgments per block = one CDSS answer × one of its drug combinations (v6: 3 → 4 answers × 3 combinations × 3
                = 36 per Part, PI 2026-12-05: the same number for every combination)
  element_cap   at most this many judgments of the same rubric element in one Part (soft, see below)
  tracks        {"<Part id>": {"cells": [cell rule, ...]}} with one cell rule per cell the Part may take judgments from:
                  {"id", "census": true}   as many as the blocks allow (all of them where their block has room)
                  {"id", "n": k}           exactly k;  {"id", "n": {"Met": a, "NotMet": b}}  exactly a / b by the Rater's verdict
                  {"id", "rest": true}     fills the places the other cells leave; "split": "verdict" keeps its Met / Not met
                                           judgments as even as the complexity order allows
                A cell without a rule is never taken.
  combo_groups  (written by the tool) {answer: [group of combination 1, 2, 3]}: the screen shows a Part combination group by
                combination group (12 judgments each: the 4 answers × 3), and a group holds the same drug combination of every
                answer as far as possible (combo_groups() below). The groups only order the screen; the blocks are the answers'
                own combinations.

Cells (by Part kind; verdict Met = the AI Rater deducted (−1), Not met = no deduction; flag = AI audit △ or ✗):
  rater_compare  disc-r1x    the two Raters' verdicts differ, the AI audit marked only Rater 1's judgment ✗
                 disc-r2x    verdicts differ, only Rater 2's judgment ✗
                 disc-bothx  verdicts differ, both ✗
                 disc-nox    verdicts differ, neither ✗
                 conc-ok     same verdict, the audit ✓ on both
                 conc-r1f    same verdict, audit flagged Rater 1's judgment only
                 conc-r2f    same verdict, audit flagged Rater 2's judgment only
                 conc-bothf  same verdict, audit flagged both
  audit_compare  a1x  audit 1 ✗ only · a2x  audit 2 ✗ only · a12x  both ✗ · a2minor  audit 1 ✓, audit 2 △ ·
                 a1minor  audit 1 △, audit 2 ✓ · a12minor  both △ · a12ok  both ✓
  main           met-ok, met-minor, met-major, notmet-ok, notmet-minor, notmet-major (Rater verdict × the shown audit's mark)
A cell split by verdict is recorded as '<cell>:Met' / '<cell>:NotMet'.

How the judgments are chosen (complexity first):
  priority = 10 × tier (high 2 · mid 1 · low 0) + overall_final + a reproducible tie-break below 0.001
  (sha256("<seed>|<Part>|g<combination group>|<rubric element>")): between judgments of the same tier and complexity the same
  rubric element wins in every answer of a combination group, so the answers of a group are judged on the same criteria where
  their cells allow. Per Part the selection is the exact optimum of
      maximise   Σ priority + 100 × (judgments of census cells) − 2 × Σ over census cells of m(m − 1)/2
                 − 0.4 × Σ over cell (verdict half where split) × block of m(m − 1)/2
                 − 0.4 × Σ over the verdict halves of a split rest cell of m(m − 1)/2 − 50 × (judgments over the element cap)
      subject to exactly per_block judgments in every block; every "n" cell exactly at its count.
  (m = judgments chosen in that group.) So census cells come first: they give way to the counts (per block and of the "n"
  cells) and, where a block cannot hold all its census judgments, to the rarer census cell (the m-th judgment of the same census
  cell costs 2 × (m − 1)); only a very large census cell could in principle lose a judgment to a non-census one (when 2 × (m − 1)
  plus the over-cap cost exceeds the bonus minus the priority gap, from about m = 15). In v6 every census judgment left out has
  its block full of census or "n"-cell judgments (tools/test_cases.py). Then the element cap (it gives way only to census cells,
  the counts and the blocks: a judgment over it costs 50 points, more than any priority difference), then complexity; inside a
  block the judgments spread over the cells.
  Solved exactly by branch-and-bound on the per-block counts: the bound of a branch is the Lagrangian relaxation (the min-cost
  flow with every rule but the per-block counts, _relax; block multipliers from a subgradient ascent, _lagrange); the incumbent
  comes from _transport (the min-cost flow with every rule but the element cap, which enters through multipliers from a
  subgradient ascent, _element_ascent; every such flow is a feasible choice because the cap is soft), first at the root and then
  in every branch; a branch takes a block over its count and either excludes or fixes its lowest-priority free judgment. More
  than NODE_LIMIT branches → an error, never a silently non-optimal choice. Checked 2026-12-05 against an independent MILP solver
  (HiGHS, outside this repository): the same optimal choice in every Part of v6; in a stress run on other rules (seeds ×
  per_block 2–4 × element_cap 2–5) every instance it solved had the MILP's optimal value, and the branch limit stopped a few
  with element_cap 2–3 (an error, never a wrong choice). The optimum need not be unique: Parts A and B of v6 each have a second
  choice of the same value (two judgments of the same cell, equal in priority, exchanged between two answers of one combination
  group); the deterministic order of the flow picks one and the frozen archive keeps it; RC and AC have a unique optimum.
  Consequences that tools/test_cases.py checks with the
  objective recomputed there: no exchange inside a block and no move of an "n" cell place to another block improves it; inside a
  cell × block no unselected judgment outranks a selected one unless its element is already at the cap.
  gc.sampling.strata[Part][cell][tier] = {N eligible, n selected} for N/n weights.
Left/right (comparison Parts): 'left' = the identity shown first (left / top) in side pattern 0, assigned like the v5 audit
order: attempt t = 0, 1, … ranks each cell's judgments by sha256("<seed>|left|<Part>|<t>|<cell>") and gives the first half (odd:
a seeded coin) identity 2; the first attempt that halves (±½) every cell, every CDSS answer, the whole Part and
(rater_compare) each direction of disagreement is kept.
"""
import collections
import hashlib
import itertools
import json

KIND_CELLS = {
    'rater_compare': ('disc-r1x', 'disc-r2x', 'disc-bothx', 'disc-nox', 'conc-ok', 'conc-r1f', 'conc-r2f', 'conc-bothf'),
    'audit_compare': ('a1x', 'a2x', 'a12x', 'a2minor', 'a1minor', 'a12minor', 'a12ok'),
    'main': ('met-ok', 'met-minor', 'met-major', 'notmet-ok', 'notmet-minor', 'notmet-major'),
}
CELL_TEXT = {
    'disc-r1x': '두 Rater 판정 다름 · 감사가 Rater 1 판정만 ✗', 'disc-r2x': '두 Rater 판정 다름 · 감사가 Rater 2 판정만 ✗',
    'disc-bothx': '두 Rater 판정 다름 · 감사가 둘 다 ✗', 'disc-nox': '두 Rater 판정 다름 · ✗ 없음',
    'conc-ok': '두 Rater 판정 같음 · 감사 둘 다 ✓', 'conc-r1f': '판정 같음 · 감사가 Rater 1 판정만 △/✗',
    'conc-r2f': '판정 같음 · 감사가 Rater 2 판정만 △/✗', 'conc-bothf': '판정 같음 · 감사가 둘 다 △/✗',
    'a1x': '감사 1만 ✗', 'a2x': '감사 2만 ✗', 'a12x': '감사 둘 다 ✗', 'a2minor': '감사 1 ✓ · 감사 2 △',
    'a1minor': '감사 1 △ · 감사 2 ✓', 'a12minor': '감사 둘 다 △', 'a12ok': '감사 둘 다 ✓',
    'met-ok': 'Rater Met · 감사 ✓', 'met-minor': 'Rater Met · 감사 △', 'met-major': 'Rater Met · 감사 ✗',
    'notmet-ok': 'Rater Not met · 감사 ✓', 'notmet-minor': 'Rater Not met · 감사 △', 'notmet-major': 'Rater Not met · 감사 ✗',
}
TIERS = ('high', 'mid', 'low')
TIER_RANK = {'high': 2, 'mid': 1, 'low': 0}
SPREAD = 0.4           # per extra judgment of the same cell in the same block / of the same verdict in a split rest cell
CENSUS_BONUS = 100.0   # per judgment of a census cell (more than any priority difference plus the over-cap cost)
EVEN = 2.0             # census cells: the m-th judgment of the same census cell in the Part costs EVEN × (m − 1), so where a block
                       # cannot hold all its census judgments the rarer cell keeps its judgment (more than a tier of complexity)
OVER_CAP = 50.0        # per judgment over the element cap (more than any priority difference, less than the census bonus)
TIE = 1e-3             # scale of the reproducible tie-break
NODE_LIMIT = 20000     # branch-and-bound nodes per Part; more → an error (never a silently non-optimal selection)
V = {'deducted': 'Met', 'met': 'NotMet'}


def rank(seed, s):
    return hashlib.sha256(('%s|%s' % (seed, s)).encode('utf-8')).hexdigest()


def phase(rec):
    return int(rec['question'].split('.')[0])


def tier_of(x, tiers):
    return 'high' if x >= tiers['high'] else 'mid' if x >= tiers['mid'] else 'low'


def block_of(judgment_id):
    """'P051_claude|C1|Q3.4-05' → 'P051_claude|C1' (one CDSS answer × one of its combinations)."""
    a, c = judgment_id.split('|')[:2]
    return '%s|%s' % (a, c)


def cell_of(kind, rec, pair=None):
    """The cell of one judgment. rec = format-3 record; pair = rater-comparison pair (rater_compare)."""
    if kind == 'rater_compare':
        v1, v2 = pair['r1']['rater']['verdict'], pair['r2']['rater']['verdict']
        m1, m2 = pair['r1']['audit']['mark'], pair['r2']['audit']['mark']
        if v1 != v2:
            x1, x2 = m1 == 'major', m2 == 'major'
            return 'disc-bothx' if x1 and x2 else 'disc-r1x' if x1 else 'disc-r2x' if x2 else 'disc-nox'
        f1, f2 = m1 != 'ok', m2 != 'ok'
        return 'conc-bothf' if f1 and f2 else 'conc-r1f' if f1 else 'conc-r2f' if f2 else 'conc-ok'
    if kind == 'audit_compare':
        m1, m2 = rec['audits'][0]['mark'], rec['audits'][1]['mark']
        if m1 == 'major' or m2 == 'major':
            return 'a12x' if m1 == m2 else 'a1x' if m1 == 'major' else 'a2x'
        if m1 == 'ok' and m2 == 'ok':
            return 'a12ok'
        if m1 == 'minor' and m2 == 'minor':
            return 'a12minor'
        return 'a2minor' if m1 == 'ok' else 'a1minor'
    m = rec['audits'][0]['mark']
    return '%s-%s' % ('met' if rec['rater']['verdict'] == 'deducted' else 'notmet', {'ok': 'ok', 'minor': 'minor', 'major': 'major'}[m])


def eligible(rec, rule):
    if rule == 'all':
        return True
    if rule == 'full_refs':
        return bool(rec['rater'].get('refs')) and all(a.get('refs') for a in rec['audits']) and not rec.get('nf')
    raise ValueError('알 수 없는 eligible 규칙: %r' % rule)


def reading_key(rec):
    return (rec['combo'], [int(x) for x in rec['question'].split('.')], rec['element'])


def load_complexity(path):
    d = json.loads(path.read_text(encoding='utf-8'))
    out = {}
    for r in d['ratings']:
        out[(r['patient'], r['element'])] = r
    return d, out


# ------------------------------------------------------------------------------------------- combination groups (screen order)
def active_classes(combination):
    """The drug classes a regimen keeps or starts (every prescription line whose decision is not '중단'), case-folded."""
    out = set()
    for d in combination.get('prescription') or []:
        c = str(d.get('class') or '').strip()
        if c and str(d.get('decision') or '').strip() != '중단':
            out.add(c.casefold())
    return frozenset(out)


def combo_groups(outputs, answers):
    """{answer: [group of combination 1, 2, …]} — the screen's combination groups, per patient (PI 2026-12-05: '조합 1 기준부터
    순차적으로', the same combination together as far as possible). Combination 1 of every answer forms group 1. For the other
    combinations every answer may be permuted; the permutations kept make the most pairs of answers whose combinations in the same
    group keep or start exactly the same drug classes (active_classes); ties → the fewest answers permuted → the lexicographically
    first choice over the answers in alphabetical order (each answer's permutations in itertools order, the identity first), so an
    answer later in the alphabet is permuted before an earlier one. outputs = {answer: CA output with 'combinations'}."""
    by_pat = {}
    for a in answers:
        by_pat.setdefault(a.split('_', 1)[0], []).append(a)
    out = {}
    for pat in sorted(by_pat):
        ans = sorted(by_pat[pat])
        cls = {a: [active_classes(c) for c in outputs[a]['combinations']] for a in ans}
        n = len(cls[ans[0]])
        if any(len(cls[a]) != n for a in ans):
            raise ValueError('환자 %s 의 답변마다 조합 수가 다릅니다' % pat)
        perms = [(0,) + p for p in itertools.permutations(range(1, n))]   # perms[k][g] = index of the combination shown in group g
        best = None
        for choice in itertools.product(range(len(perms)), repeat=len(ans)):
            score = 0
            for g in range(n):
                sets = [cls[a][perms[k][g]] for a, k in zip(ans, choice)]
                score += sum(1 for i in range(len(sets)) for j in range(i + 1, len(sets)) if sets[i] == sets[j])
            key = (-score, sum(1 for k in choice if k), choice)
            if best is None or key < best:
                best = key
        for a, k in zip(ans, best[2]):
            grp = [0] * n
            for g, ci in enumerate(perms[k]):
                grp[ci] = g + 1
            out[a] = grp
    return out


# ------------------------------------------------------------------------------------------- min-cost flow (tiny graphs)
class Flow:
    def __init__(self, n):
        self.n = n
        self.g = [[] for _ in range(n)]

    def add(self, u, v, cap, cost, tag=None):
        self.g[u].append([v, cap, cost, len(self.g[v]), tag])
        self.g[v].append([u, 0, -cost, len(self.g[u]) - 1, None])

    def run(self, s, t, need):
        """Successive shortest paths, one unit per augmentation; shortest paths by SPFA (queue-based Bellman-Ford: the
        costs may be negative, the residual graph never has a negative cycle). Returns the flow sent (<= need)."""
        flow, INF = 0, float('inf')
        while flow < need:
            dist = [INF] * self.n
            prev = [None] * self.n
            inq = [False] * self.n
            dist[s] = 0
            q = collections.deque([s])
            inq[s] = True
            while q:
                u = q.popleft()
                inq[u] = False
                du = dist[u]
                for k, e in enumerate(self.g[u]):
                    if e[1] > 0 and du + e[2] < dist[e[0]] - 1e-12:
                        dist[e[0]] = du + e[2]
                        prev[e[0]] = (u, k)
                        if not inq[e[0]]:
                            inq[e[0]] = True
                            q.append(e[0])
            if dist[t] == INF:
                break
            v = t
            while v != s:                    # one unit per augmentation (every capacity on the way is an integer >= 1)
                u, k = prev[v]
                e = self.g[u][k]
                e[1] -= 1
                self.g[v][e[3]][1] += 1
                v = u
            flow += 1
        return flow


def _relax(P, forced, banned, lam=None):
    """Min-cost flow over the free candidates (not forced, not banned) of Part problem P (select_part):
      S → element         capacity = what the element cap leaves after the forced judgments, cost 0, plus an overflow edge
                          costing OVER_CAP per judgment (the soft cap);
      element → cell × block   one edge per candidate, capacity 1, cost −(priority + census bonus) (+ lam[block]);
      cell × block → cell      slot edges costing SPREAD·(f + j) for the j-th free judgment (f = forced ones there);
      cell → TQ           an "n" cell: its count minus its forced judgments;
      cell → TR           census and rest cells: one edge each (a split rest cell: slot edges costing SPREAD·(f + j));
      TQ → T, TR → T      Σ of the counts left / the rest of the places, so every place is used and every count is met.
    Exact for every rule except the per-block counts (the branch-and-bound relaxation). lam {block: x} adds x to every judgment
    of that block (Lagrange multipliers of the per-block counts). Returns the chosen ids (forced included) or None."""
    cand, cap = P['cand'], P['cap']
    f_el, f_gu, f_g = {}, {}, {}
    free_by_el, gu_free = {}, {}
    for i in sorted(cand):
        c = cand[i]
        if i in forced:
            f_el[c['element']] = f_el.get(c['element'], 0) + 1
            f_gu[(c['gid'], c['unit'])] = f_gu.get((c['gid'], c['unit']), 0) + 1
            f_g[c['gid']] = f_g.get(c['gid'], 0) + 1
        elif i not in banned:
            free_by_el.setdefault(c['element'], []).append(c)
            gu_free.setdefault((c['gid'], c['unit']), []).append(c)
    q_left = {}
    for g, k in P['quota'].items():
        q_left[g] = k - f_g.get(g, 0)
        if q_left[g] < 0:
            return None
    need = P['total'] - len(forced)
    nq = sum(q_left.values())
    if need < nq:
        return None
    els = sorted(free_by_el)
    gus = sorted(gu_free)
    gids = sorted(set(g for g, _u in gus))
    node = {}
    for key in [('e', e) for e in els] + [('gu', g, u) for g, u in gus] + [('g', g) for g in gids]:
        node[key] = 4 + len(node)
    S, T, TQ, TR = 0, 1, 2, 3
    F = Flow(4 + len(node))
    F.add(TQ, T, nq, 0)
    F.add(TR, T, need - nq, 0)
    for g in gids:
        if g in P['quota']:
            if q_left[g]:
                F.add(node[('g', g)], TQ, q_left[g], 0)
        elif g in P['penal']:
            n_free = sum(len(v) for (gg, _u), v in gu_free.items() if gg == g)
            for j in range(n_free):
                F.add(node[('g', g)], TR, 1, P['penal'][g] * (f_g.get(g, 0) + j))
        else:
            F.add(node[('g', g)], TR, sum(len(v) for (gg, _u), v in gu_free.items() if gg == g), 0)
    for e in els:
        k = len(free_by_el[e])
        room = k if not cap else max(0, cap - f_el.get(e, 0))
        if room:
            F.add(S, node[('e', e)], min(room, k), 0)
        if k > room:
            F.add(S, node[('e', e)], k - room, OVER_CAP)
        for c in free_by_el[e]:
            F.add(node[('e', e)], node[('gu', c['gid'], c['unit'])], 1, -c['score'] + (lam[c['unit']] if lam else 0.0), tag=c['id'])
    for g, u in gus:
        f = f_gu.get((g, u), 0)
        for j in range(len(gu_free[(g, u)])):
            F.add(node[('gu', g, u)], node[('g', g)], 1, SPREAD * (f + j))
    if F.run(S, T, need) < need:
        return None
    chosen = set(forced)
    for e in els:
        for ed in F.g[node[('e', e)]]:
            if ed[4] is not None and ed[1] == 0:
                chosen.add(ed[4])
    return chosen


def _transport(P, mu, forced=frozenset(), banned=frozenset()):
    """A feasible choice (the primal side of the branch-and-bound): min-cost flow over the free candidates with the per-block
    counts, the "n" counts and every spread / evenness term exact —
      S → SQ → "n" cell (its count left), S → SR → census / rest cell (slot edges costing penal·(f + j) where the cell has an
      evenness or split term), cell → cell × block (slot edges SPREAD·(f + j)), cell × block → block (one edge per candidate,
      cost −(priority + census bonus) + mu[element]), block → T (its places left) —
    while the element cap enters only through mu {element: 0 … OVER_CAP} (Lagrange multipliers of the soft cap). The cap is
    soft, so every flow is a feasible choice whatever mu is. Returns the chosen ids (forced included) or None."""
    cand = P['cand']
    f_u, f_g, f_gu = {}, {}, {}
    free = []
    for i in sorted(cand):
        c = cand[i]
        if i in forced:
            f_u[c['unit']] = f_u.get(c['unit'], 0) + 1
            f_g[c['gid']] = f_g.get(c['gid'], 0) + 1
            f_gu[(c['gid'], c['unit'])] = f_gu.get((c['gid'], c['unit']), 0) + 1
        elif i not in banned:
            free.append(c)
    room = {u: P['room'][u] - f_u.get(u, 0) for u in P['units']}
    q_left = {g: k - f_g.get(g, 0) for g, k in P['quota'].items()}
    if any(v < 0 for v in room.values()) or any(v < 0 for v in q_left.values()):
        return None
    need = P['total'] - len(forced)
    nq = sum(q_left.values())
    if need < nq:
        return None
    size, gu_size = {}, {}
    for c in free:
        size[c['gid']] = size.get(c['gid'], 0) + 1
        gu_size[(c['gid'], c['unit'])] = gu_size.get((c['gid'], c['unit']), 0) + 1
    gids, gus = sorted(size), sorted(gu_size)
    node = {}
    for key in [('g', g) for g in gids] + [('gu', g, u) for g, u in gus] + [('u', u) for u in P['units']]:
        node[key] = 4 + len(node)
    S, T, SQ, SR = 0, 1, 2, 3
    F = Flow(4 + len(node))
    F.add(S, SQ, nq, 0)
    F.add(S, SR, need - nq, 0)
    for g in gids:
        if g in P['quota']:
            if q_left[g]:
                F.add(SQ, node[('g', g)], q_left[g], 0)
        elif g in P['penal']:
            for j in range(size[g]):
                F.add(SR, node[('g', g)], 1, P['penal'][g] * (f_g.get(g, 0) + j))
        else:
            F.add(SR, node[('g', g)], size[g], 0)
    for g, u in gus:
        f = f_gu.get((g, u), 0)
        for j in range(gu_size[(g, u)]):
            F.add(node[('g', g)], node[('gu', g, u)], 1, SPREAD * (f + j))
    for c in free:
        F.add(node[('gu', c['gid'], c['unit'])], node[('u', c['unit'])], 1, -c['score'] + mu.get(c['element'], 0.0), tag=c['id'])
    for u in P['units']:
        if room[u]:
            F.add(node[('u', u)], T, room[u], 0)
    if F.run(S, T, need) < need:
        return None
    chosen = set(forced)
    for g, u in gus:
        for ed in F.g[node[('gu', g, u)]]:
            if ed[4] is not None and ed[1] == 0:
                chosen.add(ed[4])
    return chosen


def _element_ascent(P):
    """First incumbent and the element multipliers for _transport: subgradient ascent on the multipliers of the soft element
    cap (mu_e in [0, OVER_CAP], subgradient = judgments of e − cap), from three first steps as in _lagrange. Every iterate is a
    feasible choice; the best one found is returned with the multipliers that produced it: (value, ids, mu) or None."""
    cap = P['cap']
    best = None
    els = sorted({c['element'] for c in P['cand'].values()})
    for step0 in ((1.0, 5.0, OVER_CAP / 4.0) if cap else (0.0,)):
        mu = {}
        step = step0
        for _k in range(60 if cap else 1):
            ids = _transport(P, mu)
            if ids is None:
                return None
            v = _value(P, ids)
            if best is None or v < best[0] - 1e-12:
                best = (v, ids, dict(mu))
            if not cap:
                break
            n = collections.Counter(P['cand'][i]['element'] for i in ids)
            moved = False
            for e in els:
                x = min(OVER_CAP, max(0.0, mu.get(e, 0.0) + step * (n.get(e, 0) - cap)))
                if x != mu.get(e, 0.0):
                    mu[e] = x
                    moved = True
            if not moved:
                break
            step *= 0.9
    return best


def _value(P, ids):
    """The objective of a choice (lower = better): −Σ (priority + census bonus) + spread terms + OVER_CAP × judgments over the cap."""
    cand, cap = P['cand'], P['cap']
    cost, per, cnt, gcnt = 0.0, {}, {}, {}
    for i in ids:
        c = cand[i]
        cost -= c['score']
        per[(c['gid'], c['unit'])] = per.get((c['gid'], c['unit']), 0) + 1
        cnt[c['element']] = cnt.get(c['element'], 0) + 1
        gcnt[c['gid']] = gcnt.get(c['gid'], 0) + 1
    cost += SPREAD * sum(m * (m - 1) / 2.0 for m in per.values())
    cost += sum(P['penal'][g] * m * (m - 1) / 2.0 for g, m in gcnt.items() if g in P['penal'])
    return cost + (OVER_CAP * sum(max(0, n - cap) for n in cnt.values()) if cap else 0.0)


def _counts(P, ids):
    cu = {u: 0 for u in P['units']}
    for i in ids:
        cu[P['cand'][i]['unit']] += 1
    return cu


def _lagrange(P):
    """Multipliers of the per-block counts for the bound: subgradient ascent on the Lagrangian dual
    L(lam) = min over the relaxation of [objective + Σ lam_u (count_u − per_block)] (every lam gives a valid lower bound, because
    the added term is 0 for a choice that meets the counts; the ascent only makes the bound tighter). The multipliers may have
    to reach the size of the census bonus (a block with more census judgments than places) or stay small (a few spread or
    complexity points), so the ascent runs from three first steps (2, 10, half the census bonus; each shrinking geometrically)
    and keeps the multipliers of the best bound. Returns them."""
    units, room = P['units'], P['room']
    best, best_lam = float('-inf'), {u: 0.0 for u in units}
    for step0 in (2.0, 10.0, CENSUS_BONUS / 2.0):
        lam = {u: 0.0 for u in units}
        step = step0
        for _k in range(150):
            ids = _relax(P, frozenset(), frozenset(), lam)
            if ids is None:
                break
            cu = _counts(P, ids)
            lb = _value(P, ids) + sum(lam[u] * (cu[u] - room[u]) for u in units)
            if lb > best + 1e-9:
                best, best_lam = lb, dict(lam)
            if all(cu[u] == room[u] for u in units):
                break
            for u in units:
                lam[u] += step * (cu[u] - room[u])
            step *= 0.92
    return best_lam


def _exact(P, pid):
    """The optimal choice (module docstring) or None when the counts cannot be met: branch-and-bound on the per-block counts —
    the bound of a branch is the Lagrangian relaxation (the flow without the per-block counts, multipliers from _lagrange); a block
    over its count gives two branches, its lowest-priority free judgment excluded / fixed in (a block whose fixed judgments fill
    it takes no more). A branch whose relaxed choice meets the counts is solved."""
    cand, units, room = P['cand'], P['units'], P['room']
    lam = _lagrange(P)
    first = _element_ascent(P)
    if first is None:
        return None
    best = {'v': first[0], 'ids': set(first[1])}
    mu = first[2]
    nodes = 0
    stack = [(frozenset(), frozenset())]
    while stack:                      # depth first, the 'exclude' branch first
        forced, banned = stack.pop()
        nodes += 1
        if nodes > NODE_LIMIT:
            raise ValueError('Part %s: 블록당 건수를 맞추는 최적 선택을 %d 단계 안에 찾지 못했습니다' % (pid, NODE_LIMIT))
        fu = {}
        for i in forced:
            fu[cand[i]['unit']] = fu.get(cand[i]['unit'], 0) + 1
        if any(fu.get(u, 0) > room[u] for u in units):
            continue
        full = {u for u in units if fu.get(u, 0) == room[u]}
        excl = banned | {i for i in cand if cand[i]['unit'] in full and i not in forced}
        ids = _relax(P, forced, excl, lam)
        if ids is None:
            continue
        cu = _counts(P, ids)
        v = _value(P, ids)
        if v + sum(lam[u] * (cu[u] - room[u]) for u in units) >= best['v'] - 1e-9:   # lower bound of this branch
            continue
        over = [u for u in units if cu[u] > room[u]]
        if not over:                  # the per-block counts hold (their sum is fixed): the optimum of this branch
            best['v'], best['ids'] = v, set(ids)
            continue
        feas = _transport(P, mu, forced, excl)      # a feasible choice of this branch may improve the incumbent
        if feas is not None:
            fv = _value(P, feas)
            if fv < best['v'] - 1e-12:
                best['v'], best['ids'] = fv, feas
                if v + sum(lam[u] * (cu[u] - room[u]) for u in units) >= fv - 1e-9:
                    continue
        u = max(over, key=lambda x: (cu[x] - room[x], -units.index(x)))
        c = min((i for i in ids - forced if cand[i]['unit'] == u), key=lambda i: (cand[i]['score'], i))
        stack.append((forced | {c}, banned))
        stack.append((forced, banned | {c}))
    P['nodes'] = nodes
    return best['ids']


def select_part(part, spec, recs, pairs, cx, smp, notes, groups):
    """One Part. recs {judgment id: format-3 record} (the Part's answers, sampling frame applied); pairs {id: RC pair};
    groups = combo_groups(). Returns (items [{id, cell, tier, complexity, why, left?}] in screen order — answer, combination group,
    question, element — and strata {cell: {tier: {N, n}}})."""
    seed, tiers, cap = smp['seed'], smp['tiers'], smp.get('element_cap')
    per_block = smp.get('per_block')
    if not isinstance(per_block, int) or per_block < 1:
        raise ValueError('gc.sampling.per_block 은 1 이상의 정수여야 합니다: %r' % (per_block,))
    kind, pid = part['kind'], part['id']
    answers = list(part['sequences'][0])
    cells = spec['cells']
    known = KIND_CELLS[kind]
    bad = [c['id'] for c in cells if c['id'] not in known]
    if bad:
        raise ValueError('Part %s: 알 수 없는 cell %s (가능: %s)' % (pid, bad, ', '.join(known)))
    rule = {}
    for c in cells:
        modes = [m for m in ('census', 'n', 'rest') if c.get(m) not in (None, False)]
        if len(modes) != 1:
            raise ValueError('Part %s: cell %s 에는 census · n · rest 중 하나만 씁니다' % (pid, c['id']))
        rule[c['id']] = c
    cand = {}
    for iid, rec in recs.items():
        if kind == 'rater_compare' and iid not in pairs:
            continue
        r = cx.get((rec['patient'], rec['element']))
        if r is None:
            raise ValueError('복잡도 평정이 없습니다: %s × %s (cases/expert 복잡도 파일)' % (rec['patient'], rec['element']))
        cell = cell_of(kind, rec, pairs.get(iid))
        spc = rule.get(cell)
        if spc is None:
            continue
        verdict = V[rec['rater']['verdict']]
        if isinstance(spc.get('n'), dict) or (spc.get('rest') and spc.get('split') == 'verdict'):
            gid = '%s:%s' % (cell, verdict)
        else:
            gid = cell
        answer = iid.split('|', 1)[0]
        g = groups[answer][rec['combo'] - 1]
        x = float(r['overall_final'])
        t = tier_of(x, tiers)
        tie = int(rank(seed, '%s|g%d|%s' % (pid, g, rec['element']))[:6], 16) / 16.0 ** 6 * TIE
        cand[iid] = {'id': iid, 'unit': block_of(iid), 'answer': answer, 'group': g, 'cell': cell, 'gid': gid, 'verdict': verdict,
                     'element': rec['element'], 'complexity': x, 'tier': t, 'rec': rec, 'census': bool(spc.get('census')),
                     'score': 10 * TIER_RANK[t] + x + tie + (CENSUS_BONUS if spc.get('census') else 0.0)}
    skipped = collections.Counter()
    for iid, rec in recs.items():
        if iid not in cand and not (kind == 'rater_compare' and iid not in pairs):
            skipped[cell_of(kind, rec, pairs.get(iid))] += 1
    if skipped:
        notes.append('Part %s: 규칙에 없는 cell 의 판정은 고르지 않습니다: %s' % (pid, ', '.join('%s %d건' % kv for kv in sorted(skipped.items()))))
    quota, penal = {}, {}
    for c in cells:
        n = c.get('n')
        if isinstance(n, dict):
            for v, k in n.items():
                quota['%s:%s' % (c['id'], v)] = k
        elif n is not None:
            quota[c['id']] = n
        elif c.get('rest') and c.get('split') == 'verdict':
            penal['%s:Met' % c['id']] = penal['%s:NotMet' % c['id']] = SPREAD
        elif c.get('census'):
            size = sum(1 for x in cand.values() if x['gid'] == c['id'])
            if EVEN * (size - 1) >= CENSUS_BONUS - 30:
                raise ValueError('Part %s: 우선 cell %s 이 너무 큽니다 (%d건) — n 건수로 정하세요' % (pid, c['id'], size))
            penal[c['id']] = EVEN
    for g, k in quota.items():
        have = sum(1 for x in cand.values() if x['gid'] == g)
        if have < k:
            raise ValueError('Part %s: %s 에 판정이 %d건뿐인데 %d건을 고르라고 되어 있습니다' % (pid, g, have, k))
    n_combo = max(len(v) for a, v in groups.items() if a in answers)
    blocks = ['%s|C%d' % (a, k) for a in answers for k in range(1, n_combo + 1)]
    for b in blocks:
        have = sum(1 for x in cand.values() if x['unit'] == b)
        if have < per_block:
            raise ValueError('Part %s: %s 에 고를 수 있는 판정이 %d건뿐입니다 (블록당 %d건)' % (pid, b, have, per_block))
    total = per_block * len(blocks)
    if sum(quota.values()) > total:
        raise ValueError('Part %s: n cell 의 합(%d)이 블록당 %d건 × %d블록보다 큽니다' % (pid, sum(quota.values()), per_block, len(blocks)))
    # Exact pruning: a judgment ranked below the first K of its cell × block (by priority) is never in an optimal choice, with
    # K = per_block + total // element_cap + 1. Were it chosen, at least K − (per_block − 1) better judgments of the same cell ×
    # block (distinct elements: one judgment per element in a block) would be left out, at most total // element_cap elements can
    # be at the cap, so one of them is below it: taking it instead keeps every count and the spread, costs nothing over the cap
    # and raises the priority (the tie-break makes priorities distinct inside a block).
    K = per_block + (total // cap if cap else 0) + 1
    pool, by_gu = {}, {}
    for x in cand.values():
        by_gu.setdefault((x['gid'], x['unit']), []).append(x)
    for xs in by_gu.values():
        for x in sorted(xs, key=lambda x: (-x['score'], x['id']))[:K]:
            pool[x['id']] = x
    P = {'cand': pool, 'cap': cap, 'quota': quota, 'penal': penal, 'total': total, 'units': blocks,
         'room': {b: per_block for b in blocks}}
    ids = _exact(P, pid)
    if ids is None:
        raise ValueError('Part %s: 조건(블록당 %d건, n cell 건수)을 모두 맞추는 선택이 없습니다' % (pid, per_block))
    chosen = [cand[i] for i in ids]
    # strata: N eligible / n selected per cell (verdict split) × tier
    strata = {}
    for x in cand.values():
        s = strata.setdefault(x['gid'], {}).setdefault(x['tier'], {'N': 0, 'n': 0})
        s['N'] += 1
    for x in chosen:
        strata[x['gid']][x['tier']]['n'] += 1
    strata = {g: {t: strata[g][t] for t in TIERS if t in strata[g]} for g in sorted(strata)}
    left = assign_left(part, chosen, pairs, seed) if kind != 'main' else {}
    out = []
    order = {a: i for i, a in enumerate(answers)}
    for x in sorted(chosen, key=lambda x: (order[x['answer']], x['group'], reading_key(x['rec']))):
        it = {'id': x['id'], 'cell': x['gid'], 'tier': x['tier'], 'complexity': x['complexity'],
              'why': '%s · %s · 복잡도 %.1f (%s)%s' % (x['gid'], CELL_TEXT[x['cell']], x['complexity'], x['tier'],
                                                ' · 우선 cell' if x['census'] else '')}
        if left:
            it['left'] = left[x['id']]
        out.append(it)
    for c in cells:
        if c.get('census'):
            mem = [x for x in cand.values() if x['cell'] == c['id']]
            took = sum(1 for x in chosen if x['cell'] == c['id'])
            if took < len(mem):
                notes.append('Part %s: 우선 cell %s 은 %d건 중 %d건 (나머지는 블록당 %d건 한도에 걸림)' % (pid, c['id'], len(mem), took, per_block))
    if cap:
        cnt = collections.Counter(x['element'] for x in chosen)
        over = sorted(el for el, n in cnt.items() if n > cap)
        if over:
            notes.append('Part %s: 같은 항목 한도(%d)를 넘는 항목 (우선 cell · n cell · 블록 건수 때문): %s' % (pid, cap, ', '.join(over)))
    notes.append('Part %s: 분기 %d단계' % (pid, P.get('nodes', 0)))
    return out, strata


def assign_left(part, chosen, pairs, seed):
    """{judgment id: 1 | 2} — the identity shown first (left / top) in side pattern 0, halved per cell, answer, Part and
    (rater_compare) disagreement direction."""
    groups = {}
    for x in chosen:
        groups.setdefault(x['gid'], []).append(x['id'])
    answer = {x['id']: x['answer'] for x in chosen}
    checks = [lambda i: ('answer', answer[i]), lambda i: ('all',)]
    if part['kind'] == 'rater_compare':
        checks.append(lambda i: ('direction', pairs[i]['r1']['rater']['verdict'] if pairs[i]['r1']['rater']['verdict'] !=
                                 pairs[i]['r2']['rater']['verdict'] else 'same'))
    ids = sorted(x['id'] for x in chosen)
    for t in range(200000):
        flip = {}
        for g in sorted(groups):
            key = '%s|left|%s|%d|%s' % (seed, part['id'], t, g)
            mem = sorted(groups[g], key=lambda i: rank(key, i))
            k = len(mem) // 2 + (len(mem) % 2 and int(rank(key, 'odd')[0], 16) % 2)
            for n, i in enumerate(mem):
                flip[i] = n < k
        ok = True
        for f in checks:
            tally = {}
            for i in ids:
                c = tally.setdefault(f(i), [0, 0])
                c[0] += flip[i]
                c[1] += 1
            if any(abs(2 * a - n) > 1 for a, n in tally.values()):
                ok = False
                break
        if ok:
            return {i: (2 if flip[i] else 1) for i in ids}
    raise ValueError('Part %s: 좌우 배정을 반으로 나누지 못했습니다' % part['id'])


def select(man, units3, rc_units, cx, groups):
    """man = the raw manifest dict; groups = combo_groups(CA outputs, answers). Returns (items {Part: [...]},
    strata {Part: {...}}, notes)."""
    smp = man['gc']['sampling']
    items, strata, notes = {}, {}, []
    for part in man['gc']['parts']:
        spec = smp['tracks'][part['id']]
        units = part['sequences'][0]
        recs = {}
        for b in units:
            for iid, r in units3[b]['all'].items():
                if phase(r) in smp['phases'] and eligible(r, smp['eligible']):
                    recs[iid] = r
        pairs = {}
        if part['kind'] == 'rater_compare':
            for b in units:
                pairs.update(rc_units[b]['pairs'])
        it, st = select_part(part, spec, recs, pairs, cx, smp, notes, groups)
        items[part['id']] = it
        strata[part['id']] = st
    return items, strata, notes
