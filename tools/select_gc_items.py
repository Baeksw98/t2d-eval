#!/usr/bin/env python3
"""Seeded stratified random selection of the GC judgments physicians check (set v4 and later).

    python3 tools/select_gc_items.py --set v4            # print the selection and the stratum sizes
    python3 tools/select_gc_items.py --set v4 --write    # write it into cases/sets/v4.json (gc.items, gc.sampling.strata)

The rule comes from the set manifest, "gc": {"sampling": {...}}:
  seed       a fixed string; with the same sources it always gives the same selection
  eligible   "full_refs": the AI Rater and every AI audit gave at least one reference (〔출처〕 “인용”) for the judgment, and no quote
             of that row (answer quote, Rater reference, audit reference) is marked '원문에서 찾지 못함' by the report's own check
             "all": every judgment of the block (references are shown where the report gives them)
  quotas     per unit (= block), in fill order, e.g. {"F": 2, "M": 1, "N": 2}
             F = at least one AI audit flagged the judgment (△ or ✗)
             M = every audit ✓ and the AI Rater deducted (감점 기준 Met, −1)
             N = every audit ✓ and the AI Rater did not deduct (감점 기준 Not met)
  A stratum with fewer eligible judgments than its quota gives the remaining places to the next stratum in the quota order
  (F → M → N → F …) that still has unselected judgments; the unit always gets sum(quotas) judgments when it has that many.
Inside a stratum the judgments are ranked by sha256("<seed>|<judgment id>") and the first ones are taken (a transparent,
reproducible random draw that does not depend on the Python version). The selected judgments are listed in reading order
(Phase 1, then combination, then question, then element). gc.sampling.strata records, per unit and stratum, the number of
eligible judgments (N) and the number selected (n), so an analysis can weight each checked judgment by N/n.
tools/test_cases.py checks that the manifest's gc.items equal this tool's output.
"""
import hashlib
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from cases_lib import common, gc_parse  # noqa: E402

STRATUM_TEXT = {'F': 'AI 감사 지적(△·✗)', 'M': '감사 모두 ✓ · Rater 감점(Met)', 'N': '감사 모두 ✓ · Rater 감점 없음(Not met)'}
MARK_SYM = {'ok': '✓', 'minor': '△', 'major': '✗'}
VERDICT_TXT = {'met': 'Not met (0)', 'deducted': 'Met (−1)'}


def eligible(rec, rule):
    if rule == 'all':
        return bool(rec.get('audits'))
    if rule != 'full_refs':
        raise ValueError('알 수 없는 eligible 규칙: %r' % rule)
    audits = rec.get('audits') or []
    return bool(audits) and bool(rec['rater'].get('refs')) and all(a.get('refs') for a in audits) and not rec.get('nf')


def stratum(rec):
    if any(a['mark'] != 'ok' for a in rec['audits']):
        return 'F'
    return 'M' if rec['rater']['verdict'] == 'deducted' else 'N'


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
    seed, rule, quotas = smp['seed'], smp['eligible'], smp['quotas']
    order = list(quotas)
    items, strata, notes = [], {}, []
    for key in ['%s_%s' % (p, m) for p in man['patients'] for m in man['models']]:
        recs = [r for r in units[key]['all'].values() if eligible(r, rule)]
        pool = {s: sorted([r for r in recs if stratum(r) == s], key=lambda r: rank(seed, r['id'])) for s in order}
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
    return items, strata, notes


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
    items, strata, notes = select(man, units)
    for key in strata:
        st = strata[key]
        print('%-14s %s' % (key, '  '.join('%s %d/%d' % (s, v['n'], v['N']) for s, v in st.items())))
        for it in items:
            if it['id'].startswith(key + '|'):
                print('    %-26s %s' % (it['id'].split('|', 1)[1], it['why']))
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


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
