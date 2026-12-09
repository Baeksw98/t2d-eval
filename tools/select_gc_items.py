#!/usr/bin/env python3
"""Seeded stratified random selection of the GC judgments physicians check (set v4 and later).

    python3 tools/select_gc_items.py --set v5            # print the selection and the stratum sizes
    python3 tools/select_gc_items.py --set v5 --write    # write it into cases/sets/v5.json (gc.items, gc.sampling.strata)

The rule comes from the set manifest, "gc": {"sampling": {...}}:
  seed       a fixed string; with the same sources it always gives the same selection
  phases     (optional) the Phases (first number of the question, e.g. 3 for Q3.1) a judgment may come from; default = all
  eligible   "full_refs" (v4): the AI Rater and every AI audit gave at least one reference (〔출처〕 “인용”) for the judgment, and
             no quote of that row (answer quote, Rater reference, audit reference) is marked '원문에서 찾지 못함' by the report's own check
             "cited" (v5): the AI Rater gave a reference, every audit that flagged the judgment (△/✗) gave a reference, at least one
             audit gave a reference, and no quote is marked as not found — an audit that only wrote a bare '✓' (nothing to cite)
             does not exclude the judgment (in the Dec 2026 reports audit 1 does so on almost every Phase 4–5 'Not met' judgment)
             "all": every judgment of the block (references are shown where the report gives them)
  scheme     (optional) how the strata are formed: "flag" (default, v4) or "by_audit" (v5)
  quotas     per unit (= block), in fill order, e.g. {"F": 2, "M": 1, "N": 2} or {"F1": 1, "F2": 1, "M": 1, "N": 2}
             "flag":     F = at least one AI audit flagged the judgment (△ or ✗)
             "by_audit": F1 = AI audit 1 flagged it (△ or ✗; audit 2 either way)
                         F2 = audit 1 ✓ and AI audit 2 flagged it (△ or ✗)
             both:       M = every audit ✓ and the AI Rater deducted (감점 기준 Met, −1)
                         N = every audit ✓ and the AI Rater did not deduct (감점 기준 Not met)
  audit_order (optional, two audits per judgment) "balanced" (v5): which AI audit the screen shows first. Each selected judgment
             gets "audit_first" (1 or 2 = the audit of the report shown first in pattern 0); a session in pattern 1 shows the
             other audit first (the GC backend assigns the pattern, balanced, together with the block order). The assignment
             halves every group exactly (or ±½ when it has an odd size): model × stratum, model, unit (block), Part, Part × stratum,
             Part × patient, Part × patient × stratum, patient × stratum, Part × AI Rater verdict. It is drawn like the selection: attempt t = 0, 1, … picks, in each model × stratum group, the
             subset ranked by sha256("<seed>|audit-order|<t>|<group>"), and the first attempt that halves every group is kept.
             So over the patterns, every judgment is seen with each audit first equally often, and inside one session the
             two audits are shown first equally often in every stratum, block and Part.
  A stratum with fewer eligible judgments than its quota gives the remaining places to the next stratum in the quota order
  (e.g. F1 → F2 → M → N → F1 …) that still has unselected judgments; the unit always gets sum(quotas) judgments when it has that many.
Inside a stratum the judgments are ranked by sha256("<seed>|<judgment id>") and the first ones are taken (a transparent,
reproducible random draw that does not depend on the Python version). The selected judgments are listed in reading order
(Phase 1, then combination, then question, then element). gc.sampling.strata records, per unit and stratum, the number of
eligible judgments (N) and the number selected (n), so an analysis can weight each checked judgment by N/n.
tools/test_cases.py checks that the manifest's gc.items equal this tool's output.

Tracks sets (v6, gc.sampling.tracks): tools/cases_lib/select_tracks.py (cells × complexity, exact optimum; writes gc.combo_groups too).
Sets whose Parts are of kind "audit_check" (v7~): tools/cases_lib/select_audit_check.py — per CDSS answer × combination at most
gc.sampling.audit_check.objections AI-audit objections (✗ first, then △ content, then △ 인용 불일치) + the ✓ judgments of
audit_check.ok, ranked by the same sha256 rule; gc.sampling.strata[Part][answer]["C<k>"][cell] = {N, n}. The tool prints, per
answer × combination, N/n of every cell, the selected judgments and the notes.
"""
import hashlib
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from cases_lib import common, gc_parse  # noqa: E402

STRATUM_TEXT = {'F': 'AI 감사 지적(△·✗)', 'F1': '감사 1 지적(△·✗)', 'F2': '감사 1 ✓ · 감사 2 지적(△·✗)',
                'M': '감사 모두 ✓ · Rater 감점(Met)', 'N': '감사 모두 ✓ · Rater 감점 없음(Not met)'}
SCHEMES = {'flag': ('F', 'M', 'N'), 'by_audit': ('F1', 'F2', 'M', 'N')}
MARK_SYM = {'ok': '✓', 'minor': '△', 'major': '✗'}
VERDICT_TXT = {'met': 'Not met (0)', 'deducted': 'Met (−1)'}


def eligible(rec, rule):
    audits = rec.get('audits') or []
    if rule == 'all':
        return bool(audits)
    if rule == 'full_refs':
        return bool(audits) and bool(rec['rater'].get('refs')) and all(a.get('refs') for a in audits) and not rec.get('nf')
    if rule == 'cited':
        return (bool(audits) and bool(rec['rater'].get('refs')) and all(a['mark'] == 'ok' or a.get('refs') for a in audits)
                and any(a.get('refs') for a in audits) and not rec.get('nf'))
    raise ValueError('알 수 없는 eligible 규칙: %r' % rule)


def phase(rec):
    return int(rec['question'].split('.')[0])


def stratum(rec, scheme='flag'):
    marks = [a['mark'] for a in rec['audits']]
    if scheme == 'by_audit':
        if marks[0] != 'ok':
            return 'F1'
        if any(m != 'ok' for m in marks[1:]):
            return 'F2'
    elif scheme != 'flag':
        raise ValueError('알 수 없는 scheme: %r' % scheme)
    elif any(m != 'ok' for m in marks):
        return 'F'
    return 'M' if rec['rater']['verdict'] == 'deducted' else 'N'


def in_sample_frame(rec, smp):
    """The eligibility rule of a manifest's gc.sampling: phases (optional) + eligible."""
    ph = smp.get('phases')
    return (not ph or phase(rec) in ph) and eligible(rec, smp['eligible'])


def rank(seed, item_id):
    return hashlib.sha256(('%s|%s' % (seed, item_id)).encode('utf-8')).hexdigest()


def reading_key(rec):
    q = [int(x) for x in rec['question'].split('.')]
    return (rec['combo'], q, rec['element'])


def why(rec, st):
    marks = ' · '.join('감사 %d %s%s' % (i + 1, MARK_SYM[a['mark']], (' → ' + VERDICT_TXT[a['corrected']]) if a['corrected'] else '')
                       for i, a in enumerate(rec['audits']))
    return '층 %s (%s) · Rater %s · %s' % (st, STRATUM_TEXT[st], VERDICT_TXT[rec['rater']['verdict']], marks)


def select(man, units):
    """units {key: parsed unit}. Returns (items [{id, why, stratum}], strata {unit: {F: {N, n}, …}}, notes [str])."""
    smp = man['gc']['sampling']
    seed, quotas, scheme = smp['seed'], smp['quotas'], smp.get('scheme', 'flag')
    order = list(quotas)
    if scheme not in SCHEMES or sorted(order) != sorted(SCHEMES[scheme]):
        raise ValueError('quotas %s 가 scheme %r 의 층 %s 과 맞지 않습니다' % (order, scheme, list(SCHEMES.get(scheme, ()))))
    items, strata, notes = [], {}, []
    for key in ['%s_%s' % (p, m) for p in man['patients'] for m in man['models']]:
        recs = [r for r in units[key]['all'].values() if in_sample_frame(r, smp)]
        pool = {s: sorted([r for r in recs if stratum(r, scheme) == s], key=lambda r: rank(seed, r['id'])) for s in order}
        want = dict(quotas)
        for i, s in enumerate(order):        # shortfall → the next strata in order (cyclic)
            short = want[s] - len(pool[s])
            if short <= 0:
                continue
            want[s] = len(pool[s])
            for t in order[i + 1:] + order[:i]:
                room = len(pool[t]) - want[t]
                give = min(room, short)
                if give > 0:
                    want[t] += give
                    short -= give
                    notes.append('%s: 층 %s 에 판정이 %d건뿐이라 %d건을 층 %s 에서 더 골랐습니다' % (key, s, len(pool[s]), give, t))
                if not short:
                    break
            if short:
                notes.append('%s: 자격을 갖춘 판정이 모자라 %d건을 덜 골랐습니다' % (key, short))
        picked = []
        for s in order:
            picked += [(r, s) for r in pool[s][:want[s]]]
        strata[key] = {s: {'N': len(pool[s]), 'n': want[s]} for s in order}
        for r, s in sorted(picked, key=lambda x: reading_key(x[0])):
            items.append({'id': r['id'], 'stratum': s, 'why': why(r, s)})
    ao = smp.get('audit_order')
    if ao:
        if ao != 'balanced':
            raise ValueError('알 수 없는 audit_order: %r ("balanced" 만 됩니다)' % ao)
        recs = {it['id']: units[it['id'].split('|', 1)[0]]['all'][it['id']] for it in items}
        if any(len(recs[i]['audits']) != 2 for i in recs):
            raise ValueError('audit_order 는 AI 감사가 둘인 판정에만 쓸 수 있습니다')
        first = audit_order(man, items, recs)
        for it in items:
            it['audit_first'] = first[it['id']]
    return items, strata, notes


def _part_of(man):
    """unit key → Part id (from the manifest's explicit gc.parts; {} when the Parts are 'auto')."""
    out = {}
    for p in (man['gc'].get('parts') if isinstance(man['gc'].get('parts'), list) else []):
        for k in (p.get('sequences') or [[]])[0]:
            out[k] = p['id']
    return out


def audit_order(man, items, recs):
    """{judgment id: 1 | 2} — the audit shown first in pattern 0 (see audit_order in the module doc)."""
    seed = man['gc']['sampling']['seed']
    part_of = _part_of(man)

    def unit(it):
        return it['id'].split('|', 1)[0]

    def patient(it):
        return unit(it).split('_', 1)[0]

    def model(it):
        return unit(it).split('_', 1)[1]

    groups = {}                                   # model × stratum: the groups that are drawn
    for it in items:
        groups.setdefault('%s/%s' % (model(it), it['stratum']), []).append(it['id'])
    checks = [lambda it: ('model', model(it)), lambda it: ('unit', unit(it))]
    if part_of:
        checks += [lambda it: ('part', part_of.get(unit(it))), lambda it: ('part-stratum', part_of.get(unit(it)), it['stratum']),
                   lambda it: ('part-patient', part_of.get(unit(it)), patient(it)),
                   lambda it: ('part-patient-stratum', part_of.get(unit(it)), patient(it), it['stratum'])]
    checks.append(lambda it: ('patient-stratum', patient(it), it['stratum']))
    checks.append(lambda it: ('part-rater', part_of.get(unit(it)), recs[it['id']]['rater']['verdict']))
    for t in range(200000):
        flip = {}
        for g in sorted(groups):
            ids = sorted(groups[g], key=lambda i: rank('%s|audit-order|%d|%s' % (seed, t, g), i))
            k = len(ids) // 2 + (len(ids) % 2 and int(rank('%s|audit-order|%d|%s' % (seed, t, g), 'odd')[0], 16) % 2)
            for n, i in enumerate(ids):
                flip[i] = n < k
        ok = True
        for f in checks:
            tally = {}
            for it in items:
                c = tally.setdefault(f(it), [0, 0])
                c[0] += flip[it['id']]
                c[1] += 1
            if any(abs(2 * a - n) > 1 for a, n in tally.values()):
                ok = False
                break
        if ok:
            return {i: (2 if flip[i] else 1) for i in flip}
    raise ValueError('audit_order: 모든 묶음을 반으로 나누는 배정을 찾지 못했습니다')


def main(argv):
    sid = argv[argv.index('--set') + 1] if '--set' in argv else None
    if not sid:
        print(__doc__)
        return 2
    path = common.ROOT / 'cases' / 'sets' / (sid + '.json')
    raw = path.read_text(encoding='utf-8')
    man = json.loads(raw)
    probs = common.Problems()
    models = common.load_models(probs)
    units = {}
    for f in man['sources']['gc']:
        for u in gc_parse.parse(common.ROOT / 'cases' / 'sources' / f, models, probs):
            units[u['key']] = u
    if probs.errors:
        for e in probs.errors:
            print('오류:', e, file=sys.stderr)
        return 1
    if any(isinstance(p, dict) and p.get('kind') == 'audit_check' for p in (man['gc'].get('parts') if isinstance(man['gc'].get('parts'), list) else [])):
        return main_audit_check(argv, sid, path, man, units, models, probs)
    if isinstance((man['gc'].get('sampling') or {}).get('tracks'), dict):
        return main_tracks(argv, sid, path, man, units, models, probs)
    items, strata, notes = select(man, units)
    for key in strata:
        st = strata[key]
        print('%-14s %s' % (key, '  '.join('%s %d/%d' % (s, v['n'], v['N']) for s, v in st.items())))
        for it in items:
            if it['id'].startswith(key + '|'):
                print('    %-26s %s%s' % (it['id'].split('|', 1)[1], it['why'],
                                       ' · 먼저 보이는 감사(pattern 0) %d' % it['audit_first'] if it.get('audit_first') else ''))
    for n in notes:
        print('※', n)
    if '--write' in argv:
        if man.get('status') == 'frozen':
            print('오류: 세트 %s 는 frozen 입니다 — 선정을 바꾸지 않습니다' % sid, file=sys.stderr)
            return 1
        man['gc']['items'] = items
        man['gc']['sampling']['strata'] = strata
        path.write_text(json.dumps(man, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print('wrote', path)
    return 0


def main_tracks(argv, sid, path, man, units, models, probs):
    """Tracks sets (v6~): cases_lib/select_tracks.py. --complexity PATH overrides gc.sampling.complexity (dry runs only)."""
    from cases_lib import ca_parse, select_tracks
    rc_units = {}
    for f in man['sources'].get('gc_rater_compare') or []:
        rc_units.update(gc_parse.parse_rater_compare(common.ROOT / 'cases' / 'sources' / f, models, probs))
    outputs, _pat, _loc = ca_parse.parse_sources([common.ROOT / 'cases' / 'sources' / f for f in man['sources']['ca']], models, probs)
    if probs.errors:
        for e in probs.errors:
            print('오류:', e, file=sys.stderr)
        return 1
    groups = select_tracks.combo_groups(outputs, ['%s_%s' % (pt, mo) for pt in man['patients'] for mo in man['models']])
    cpath = pathlib.Path(argv[argv.index('--complexity') + 1]) if '--complexity' in argv else common.ROOT / 'cases' / man['gc']['sampling']['complexity']
    _d, cx = select_tracks.load_complexity(cpath)
    items, strata, notes = select_tracks.select(man, units, rc_units, cx, groups)
    print('조합 그룹 (combo_groups): %s' % ', '.join('%s %s' % (a, g) for a, g in sorted(groups.items())))
    for pid, lst in items.items():
        st = strata[pid]
        print('Part %s: %d건' % (pid, len(lst)))
        for g in st:
            print('    %-18s %s' % (g, '  '.join('%s %d/%d' % (t, v['n'], v['N']) for t, v in st[g].items())))
        for it in lst:
            print('      %-36s %s%s' % (it['id'], it['why'], ' · left %d' % it['left'] if it.get('left') else ''))
    for n in notes:
        print('※', n)
    if '--write' in argv:
        if man.get('status') == 'frozen':
            print('오류: 세트 %s 는 frozen 입니다 — 선정을 바꾸지 않습니다' % sid, file=sys.stderr)
            return 1
        if '--complexity' in argv:
            print('오류: --complexity (시험용 평정) 로는 --write 하지 않습니다', file=sys.stderr)
            return 1
        man['gc']['items'] = items
        man['gc']['sampling']['strata'] = strata
        man['gc']['combo_groups'] = groups
        path.write_text(json.dumps(man, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print('wrote', path)
    return 0


def main_audit_check(argv, sid, path, man, units, models, probs):
    """Sets whose Parts are of kind 'audit_check' (v7~): cases_lib/select_audit_check.py. Prints per CDSS answer × combination
    the eligible N / selected n of every cell, the selected judgments and the notes. --write fills gc.items and gc.sampling.strata."""
    from cases_lib import ca_parse, select_audit_check, select_tracks
    outputs, _pat, _loc = ca_parse.parse_sources([common.ROOT / 'cases' / 'sources' / f for f in man['sources']['ca']], models, probs)
    if probs.errors:
        for e in probs.errors:
            print('오류:', e, file=sys.stderr)
        return 1
    n_combos = {k: len(o.get('combinations') or []) for k, o in outputs.items()}
    cx = None   # set v9~: no complexity ratings (sampling.complexity absent)
    if man['gc']['sampling'].get('complexity'):
        _d, cx = select_tracks.load_complexity(common.ROOT / 'cases' / man['gc']['sampling']['complexity'])
    try:
        items, strata, notes = select_audit_check.select(man, units, cx, n_combos)
    except ValueError as e:
        print('오류:', e, file=sys.stderr)
        return 1
    rule = select_audit_check.rule_of(man['gc']['sampling'])
    if select_audit_check.is_v11(rule):
        print('규칙 (v11): 조합마다 정확히 %d건 = 감점 없음 ✓ %d건 + 나머지는 ✗ → △(감점) → △(감점 없음) → 감점 ✓ 순 · seed %r' % (
            rule['total'], rule['notmet_ok'], man['gc']['sampling']['seed']))
    elif select_audit_check.is_v9(rule):
        print('규칙 (v9): 조합마다 정확히 %d건 = ✗ 모두 + 일치 판정을 AI 채점 판정 감점 / 감점 없음 반반 (각각 △ %d건 먼저, 나머지 ✓) · seed %r' % (
            rule['total'], rule['minor_first'], man['gc']['sampling']['seed']))
    elif rule.get('total'):
        print('규칙: 조합마다 정확히 %d건 = 이의(✗ → △ 내용 → △ 인용) 최대 %d건 + 감사 ✓ %d건 (met-ok / notmet-ok 번갈아), '
              '이의가 모자라면 ✓ 로 채움 · seed %r' % (rule['total'], rule['objections'], rule['ok'], man['gc']['sampling']['seed']))
    else:
        print('규칙: 조합마다 이의(✗ → △ 내용 → △ 인용) 최대 %d건 + 감사 ✓ %s · seed %r' % (
            rule['objections'], ' + '.join('%s %d' % kv for kv in rule['ok'].items()), man['gc']['sampling']['seed']))
    for pid, lst in items.items():
        per = {}
        for it in lst:
            a, c = it['id'].split('|')[:2]
            per.setdefault(a, {}).setdefault(c, 0)
            per[a][c] += 1
        for a, st in strata[pid].items():           # combinations without a judgment count as 0
            for c in st:
                per.setdefault(a, {}).setdefault(c, 0)
        lo, hi = select_audit_check.counts_range(per)
        print('Part %s: 자료 %d건 · 세션당 %d–%d건 (모델마다 고른 조합에 따라)' % (pid, len(lst), lo, hi))
        for a, st in strata[pid].items():
            for c, cells in st.items():
                ids = [it for it in lst if it['id'].startswith('%s|%s|' % (a, c))]
                print('  %-14s %s  %s  → %d건' % (a, c, '  '.join('%s %d/%d' % (cell, v['n'], v['N']) for cell, v in cells.items()), len(ids)))
                for it in ids:
                    print('      %-10s %s' % (it['id'].split('|')[2], it['why']))
    for n in notes:
        print('※', n)
    if not notes:
        print('※ 메모 없음: 모든 답변 × 조합에 감사 ✓ 두 칸(met-ok · notmet-ok)이 다 있고, ✗ 가 이의 한도를 넘는 조합도 없습니다')
    if '--write' in argv:
        if man.get('status') == 'frozen':
            print('오류: 세트 %s 는 frozen 입니다 — 선정을 바꾸지 않습니다' % sid, file=sys.stderr)
            return 1
        man['gc']['items'] = items
        man['gc']['sampling']['strata'] = strata
        path.write_text(json.dumps(man, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print('wrote', path)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
