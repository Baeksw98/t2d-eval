"""Selection of the GC judgments of a tracks set (v6~): cells × clinical complexity, per Part (tools/select_gc_items.py).

The rule is in the manifest, "gc": {"sampling": {...}}:
  seed          fixed string; the same sources and expert ratings always give the same selection
  phases        Phases a judgment may come from (v6: 3, 4, 5)
  eligible      "all" (every judgment of those Phases; a quote the report marks as not found stays in and is flagged on screen)
                or "full_refs" (as tools/select_gc_items.py)
  complexity    expert ratings file (cases/expert/gc_complexity.json): per patient × rubric element, overall_final 1–5 =
                how demanding the element is for a diabetes specialist to judge for this patient (two independent expert passes
                blind to every AI output, disagreements adjudicated)
  tiers         {"high": 3.5, "mid": 2.5}: high = overall_final >= 3.5, mid >= 2.5, low below
  element_cap   at most this many judgments of the same rubric element in one Part (census cells count, are never cut)
  tracks        {"<Part id>": {"cells": [{"id", "census": true} | {"id", "n": k} | {"id", "n": {"Met": a, "NotMet": b}}],
                               "per_unit": k (main Parts: exactly k judgments per CDSS answer)}}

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
A cell with a verdict split ("n": {"Met": a, "NotMet": b}) is recorded as '<cell>:Met' / '<cell>:NotMet'.

How the judgments are chosen inside a cell (disproportionate stratified selection, complexity first):
  priority = 10 × tier (high 2 · mid 1 · low 0) + overall_final + a reproducible tie-break below 0.001
  (sha256("<seed>|<judgment id>")). Per Part the selection is the exact optimum of
      maximise   Σ priority − 0.4 × Σ over cell × CDSS answer of m(m − 1)/2      (m = judgments taken from that answer in
                 that cell: the k-th judgment from the same answer costs 0.4·(k − 1) points, so a cell spreads over the answers)
      subject to every cell filled exactly (census cells: all of them, never cut); main Parts: exactly per_unit judgments per
                 CDSS answer; at most element_cap judgments of one rubric element in the Part.
  The element cap is soft: a judgment over it costs 1000 points (more than any priority difference), so it is exceeded only where
  the cell quotas and per-answer counts cannot be met otherwise (or by census cells), by as few judgments as possible, and the
  selection reports it. Solved by branch-and-bound: the min-cost flow without the element cap is the relaxation (a lower bound);
  a branch takes an element over the cap and either excludes or fixes the lowest-priority of its free judgments. Consequences
  that tools/test_cases.py checks: within a cell × answer no unselected judgment outranks a selected one unless its element is
  already at the cap; within a cell no unselected judgment of a higher tier remains unless its element is at the cap.
  gc.sampling.strata[Part][cell][tier] = {N eligible, n selected} for N/n weights (census cells: n = N).
Left/right (comparison Parts): 'left' = the identity shown first in side pattern 0, assigned like the v5 audit order: attempt
t = 0, 1, … ranks each cell's judgments by sha256("<seed>|left|<Part>|<t>|<cell>") and gives the first half (odd: a seeded coin)
identity 2; the first attempt that halves (±½) every cell, every CDSS answer, the whole Part and (rater_compare) each
direction of disagreement is kept.
"""
import collections
import hashlib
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
SPREAD = 0.4
V = {'deducted': 'Met', 'met': 'NotMet'}


def rank(seed, s):
    return hashlib.sha256(('%s|%s' % (seed, s)).encode('utf-8')).hexdigest()


def phase(rec):
    return int(rec['question'].split('.')[0])


def tier_of(x, tiers):
    return 'high' if x >= tiers['high'] else 'mid' if x >= tiers['mid'] else 'low'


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


OVER_CAP = 1000.0      # cost of one judgment over the element cap (any priority difference is below 25 points)
NODE_LIMIT = 20000     # branch-and-bound nodes per Part; more → an error (never a silently non-optimal selection)


def _relax(groups, quota, units, cap, census_count, forced, banned, lam=None):
    """Min-cost flow  S → rubric element → cell × answer → cell → T  over the free candidates (not forced, not banned):
      S → element         capacity = what the element cap leaves after census and forced judgments, cost 0, plus an overflow
                          edge costing OVER_CAP per judgment (the soft cap);
      element → cell × answer   one edge per candidate, capacity 1, cost −priority;
      cell × answer → cell      slot edges costing SPREAD·(f + j) for the j-th free judgment (f = forced ones there): convex,
                          so the flow uses them in order and pays exactly 0.4 × m(m − 1)/2;
      cell → T            the cell's quota minus its forced judgments (must be filled).
    Exact for every rule except the per-answer counts of the main Parts (the branch-and-bound relaxation; the comparison Parts
    have no per-answer count, so there it is the optimum itself). lam {answer: x} adds x to the cost of every judgment of that
    answer (Lagrange multipliers of the per-answer counts). Returns the chosen ids (forced included) or None."""
    gids = sorted(groups)
    free_by_el, gu_free, f_el, f_gu, f_g = {}, {}, {}, {}, {}
    for g in gids:
        for u in units:
            for c in groups[g].get(u, []):
                if c['id'] in forced:
                    f_el[c['element']] = f_el.get(c['element'], 0) + 1
                    f_gu[(g, u)] = f_gu.get((g, u), 0) + 1
                    f_g[g] = f_g.get(g, 0) + 1
                elif c['id'] not in banned:
                    free_by_el.setdefault(c['element'], []).append(c)
                    gu_free.setdefault((g, u), []).append(c)
    els = sorted(free_by_el)
    gus = [(g, u) for g in gids for u in units if (g, u) in gu_free]
    node = {}
    for key in [('e', e) for e in els] + [('gu', g, u) for g, u in gus] + [('g', g) for g in gids]:
        node[key] = 2 + len(node)
    S, T = 0, 1
    F = Flow(2 + len(node))
    need = 0
    for g in gids:
        q = quota[g] - f_g.get(g, 0)
        if q < 0:
            return None
        if q:
            F.add(node[('g', g)], T, q, 0)
            need += q
    for e in els:
        k = len(free_by_el[e])
        room = k if not cap else max(0, cap - census_count.get(e, 0) - f_el.get(e, 0))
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


def _value(ids, cand, census_count, cap):
    """The objective of a choice (lower = better): −Σ priority + 0.4 × Σ m(m − 1)/2 + OVER_CAP × judgments over the cap."""
    cost, per, cnt = 0.0, {}, dict(census_count)
    for i in ids:
        c = cand[i]
        cost -= c['score']
        per[(c['gid'], c['unit'])] = per.get((c['gid'], c['unit']), 0) + 1
        cnt[c['element']] = cnt.get(c['element'], 0) + 1
    cost += SPREAD * sum(m * (m - 1) / 2.0 for m in per.values())
    return cost + (OVER_CAP * sum(max(0, n - cap) for n in cnt.values()) if cap else 0.0)


def _lagrange(groups, quota, units, room, cap, census_count, cand):
    """Multipliers of the per-answer counts for the bound of the main Parts: subgradient ascent on the Lagrangian dual
    L(lam) = min over the relaxation of [objective + Σ lam_u (count_u − room_u)] (every lam gives a valid lower bound, because
    the added term is 0 for a choice that meets the counts; the ascent only makes the bound tighter). Returns the best lam."""
    lam = {u: 0.0 for u in units}
    best, best_lam, step = float('-inf'), dict(lam), 2.0
    for _k in range(80):
        ids = _relax(groups, quota, units, cap, census_count, frozenset(), frozenset(), lam)
        if ids is None:
            return best_lam
        cu = {u: 0 for u in units}
        for i in ids:
            cu[cand[i]['unit']] += 1
        lb = _value(ids, cand, census_count, cap) + sum(lam[u] * (cu[u] - room[u]) for u in units)
        if lb > best + 1e-9:
            best, best_lam = lb, dict(lam)
        if all(cu[u] == room[u] for u in units):
            break
        for u in units:
            lam[u] += step * (cu[u] - room[u])
        step *= 0.9
    return best_lam


def _exact(groups, quota, units, room, cap, census_count, pid):
    """The optimal choice of the sampled (non-census) judgments (module docstring) or None when the quotas cannot be met.
    room None (comparison Parts): one flow (_relax is exact). room {answer: k} (main Parts): branch-and-bound on the
    per-answer counts — the bound of a branch is the Lagrangian relaxation (the flow without the per-answer counts, their
    multipliers from _lagrange); an answer over its count gives two branches, its lowest-priority free judgment excluded /
    fixed in (an answer whose fixed judgments fill it takes no more). A branch whose relaxed choice meets the counts is solved."""
    if room is None:
        return _relax(groups, quota, units, cap, census_count, frozenset(), frozenset())
    cand = {c['id']: c for g in groups.values() for us in g.values() for c in us}
    lam = _lagrange(groups, quota, units, room, cap, census_count, cand)
    best = {'v': float('inf'), 'ids': None}
    nodes = 0
    stack = [(frozenset(), frozenset())]
    while stack:                      # depth first, the 'exclude' branch first
        forced, banned = stack.pop()
        nodes += 1
        if nodes > NODE_LIMIT:
            raise ValueError('Part %s: 답변당 건수를 맞추는 최적 선택을 %d 단계 안에 찾지 못했습니다' % (pid, NODE_LIMIT))
        fu = {}
        for i in forced:
            fu[cand[i]['unit']] = fu.get(cand[i]['unit'], 0) + 1
        if any(fu.get(u, 0) > room[u] for u in units):
            continue
        full = {u for u in units if fu.get(u, 0) == room[u]}
        excl = banned | {i for i in cand if cand[i]['unit'] in full and i not in forced}
        ids = _relax(groups, quota, units, cap, census_count, forced, excl, lam)
        if ids is None:
            continue
        cu = {u: 0 for u in units}
        for i in ids:
            cu[cand[i]['unit']] += 1
        v = _value(ids, cand, census_count, cap)
        if v + sum(lam[u] * (cu[u] - room[u]) for u in units) >= best['v'] - 1e-9:   # lower bound of this branch
            continue
        over = [u for u in units if cu[u] > room[u]]
        if not over:                  # the per-answer counts hold (their sum is fixed): the optimum of this branch
            best['v'], best['ids'] = v, set(ids)
            continue
        u = max(over, key=lambda x: (cu[x] - room[x], -units.index(x)))
        c = min((i for i in ids - forced if cand[i]['unit'] == u), key=lambda i: (cand[i]['score'], i))
        stack.append((forced | {c}, banned))
        stack.append((forced, banned | {c}))
    return best['ids']


def select_part(part, spec, recs, pairs, cx, smp, notes):
    """One Part. recs {judgment id: format-3 record} (the Part's answers, sampling frame applied); pairs {id: RC pair}.
    Returns (items [{id, cell, tier, complexity, why, left?}] in sequence/reading order, strata {cell: {tier: {N, n}}})."""
    seed, tiers, cap = smp['seed'], smp['tiers'], smp.get('element_cap')
    kind = part['kind']
    units = list(part['sequences'][0])
    cand = []
    for iid, rec in recs.items():
        if kind == 'rater_compare' and iid not in pairs:
            continue
        r = cx.get((rec['patient'], rec['element']))
        if r is None:
            raise ValueError('복잡도 평정이 없습니다: %s × %s (cases/expert 복잡도 파일)' % (rec['patient'], rec['element']))
        c = cell_of(kind, rec, pairs.get(iid))
        x = float(r['overall_final'])
        cand.append({'id': iid, 'unit': iid.split('|', 1)[0], 'cell': c, 'verdict': V[rec['rater']['verdict']],
                     'element': rec['element'], 'complexity': x, 'tier': tier_of(x, tiers), 'rec': rec,
                     'score': 10 * TIER_RANK[tier_of(x, tiers)] + x + int(rank(seed, iid)[:8], 16) / 16.0 ** 8 * 1e-3})
    cells = spec['cells']
    known = KIND_CELLS[kind]
    bad = [c['id'] for c in cells if c['id'] not in known]
    if bad:
        raise ValueError('Part %s: 알 수 없는 cell %s (가능: %s)' % (part['id'], bad, ', '.join(known)))
    missing = sorted(set(c['cell'] for c in cand) - set(c['id'] for c in cells))
    if missing:
        notes.append('Part %s: 규칙에 없는 cell 의 판정은 고르지 않습니다: %s' % (part['id'], ', '.join(
            '%s %d건' % (m, sum(1 for c in cand if c['cell'] == m)) for m in missing)))
    picked, groups, quota, census_ids = [], {}, {}, set()
    gcell = {}
    for c in cells:
        mem = [x for x in cand if x['cell'] == c['id']]
        if c.get('census'):
            for x in mem:
                x['gid'] = c['id']
            picked += mem
            census_ids.update(x['id'] for x in mem)
            continue
        n = c['n']
        split = n if isinstance(n, dict) else {None: n}
        for v, k in split.items():
            gid = c['id'] if v is None else '%s:%s' % (c['id'], v)
            sub = [x for x in mem if v is None or x['verdict'] == v]
            for x in sub:
                x['gid'] = gid
            if len(sub) < k:
                raise ValueError('Part %s: %s 에 판정이 %d건뿐인데 %d건을 고르라고 되어 있습니다' % (part['id'], gid, len(sub), k))
            groups[gid] = {}
            for x in sorted(sub, key=lambda x: -x['score']):
                groups[gid].setdefault(x['unit'], []).append(x)
            quota[gid] = k
            gcell[gid] = c['id']
    per_unit = spec.get('per_unit')
    fixed, census_count = {}, {}
    for x in picked:
        fixed[x['unit']] = fixed.get(x['unit'], 0) + 1
        census_count[x['element']] = census_count.get(x['element'], 0) + 1
    room = None
    if per_unit:
        # census judgments already fill part of each answer's per_unit
        if any(fixed.get(u, 0) > per_unit for u in units):
            raise ValueError('Part %s: 전수 cell 만으로 답변당 %d건을 넘습니다' % (part['id'], per_unit))
        room = {u: per_unit - fixed.get(u, 0) for u in units}
        if sum(room.values()) != sum(quota.values()):
            raise ValueError('Part %s: cell 건수 합(%d)이 답변당 %d건 × %d개 − 전수 %d건과 다릅니다' % (
                part['id'], sum(quota.values()), per_unit, len(units), sum(fixed.values())))
    ids = _exact(groups, quota, units, room, cap, census_count, part['id'])
    if ids is None:
        raise ValueError('Part %s: 조건(cell 건수, 답변당 건수)을 모두 맞추는 선택이 없습니다' % part['id'])
    chosen = list(picked) + [c for g in sorted(groups) for u in units for c in groups[g].get(u, []) if c['id'] in ids]
    # strata: N eligible / n selected per cell (verdict split) × tier
    strata = {}
    for x in cand:
        gid = x.get('gid')
        if gid is None:
            continue
        s = strata.setdefault(gid, {}).setdefault(x['tier'], {'N': 0, 'n': 0})
        s['N'] += 1
    for x in chosen:
        strata[x['gid']][x['tier']]['n'] += 1
    strata = {g: {t: strata[g][t] for t in TIERS if t in strata[g]} for g in strata}
    left = assign_left(part, chosen, pairs, seed) if kind != 'main' else {}
    out = []
    order = {u: i for i, u in enumerate(units)}
    for x in sorted(chosen, key=lambda x: (order[x['unit']], reading_key(x['rec']))):
        it = {'id': x['id'], 'cell': x['gid'], 'tier': x['tier'], 'complexity': x['complexity'],
              'why': '%s · %s · 복잡도 %.1f (%s)%s' % (x['gid'], CELL_TEXT[x['cell']], x['complexity'], x['tier'],
                                                ' · 전수' if x['id'] in census_ids else '')}
        if left:
            it['left'] = left[x['id']]
        out.append(it)
    if cap:
        cnt = {}
        for x in chosen:
            cnt[x['element']] = cnt.get(x['element'], 0) + 1
        over = sorted(el for el, n in cnt.items() if n > cap)
        if over:
            notes.append('Part %s: 같은 항목 한도(%d)를 넘는 항목 (전수 cell 이거나 그 cell 의 후보가 모자람): %s' % (part['id'], cap, ', '.join(over)))
    return out, strata


def assign_left(part, chosen, pairs, seed):
    """{judgment id: 1 | 2} — the identity shown first (left / top) in side pattern 0, halved per cell, answer, Part and
    (rater_compare) disagreement direction."""
    groups = {}
    for x in chosen:
        groups.setdefault(x['gid'], []).append(x['id'])
    unit = {x['id']: x['unit'] for x in chosen}
    checks = [lambda i: ('unit', unit[i]), lambda i: ('all',)]
    if part['kind'] == 'rater_compare':
        checks.append(lambda i: ('direction', pairs[i]['r1']['rater']['verdict'] if pairs[i]['r1']['rater']['verdict'] !=
                                 pairs[i]['r2']['rater']['verdict'] else 'same'))
    ids = [x['id'] for x in chosen]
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


def select(man, units3, rc_units, cx):
    """man = the raw manifest dict. Returns (items {Part: [...]}, strata {Part: {...}}, notes)."""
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
        it, st = select_part(part, spec, recs, pairs, cx, smp, notes)
        items[part['id']] = it
        strata[part['id']] = st
    return items, strata, notes
