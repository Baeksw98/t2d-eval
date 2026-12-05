"""GC tracks (set v6 and later): Parts of different kinds built on the same CDSS answers.

  kind 'main'           the AI Rater's judgment and the AI audit(s) named in the Part's judges.audits (v6: one audit) —
                        the GC instrument of the main evaluation (질문 1 Rater → AI 감사 → 질문 2 감사)
  kind 'rater_compare'  two AI Raters' judgments of the same rubric element side by side (Rater 1 = the format-3 documents'
                        Rater, Rater 2 = the rater-comparison document, cases/sources/gc/*rater_compare*.md). Each Rater's AI audit
                        is kept for the analysis (backend copy only) and is not shown.
  kind 'audit_compare'  the AI Rater's judgment and two AI audits side by side (format-3 audits 1 and 2)

Keys: a main Part's unit is the answer's key (P051_claude); a comparison Part prefixes its Part id (RC/P051_claude), so one
answer can appear in several Parts with different judgments and the backend's item index stays unique. Item ids follow the same
rule (RC/P051_claude|C1|Q3.3-01); base_id is the judgment id in the source documents; 'out' names the CDSS answer
(T2D_DATA.outputs key) the unit shows. Identities (cases/models.json "ai_models") are recorded in the manifest and in the
backend copy only; the screen data uses positions: raters[0] / audits[0] = identity 1, raters[1] / audits[1] = identity 2,
'left' = the identity shown first (left on a wide screen, top on a phone) in side pattern 0.

Guideline references: GC_DATA.sources[element] = guideline.source_map (the element's source items and, per passage, its item);
every guideline reference gets 'seg' = the passage(s) its quote is taken from (guideline.locate).
"""
import copy

from . import guideline

KINDS = ('main', 'rater_compare', 'audit_compare')
PREFIXED = ('rater_compare', 'audit_compare')
GUIDE_PREFIX = '가이드라인 '


def unit_key(part, base):
    return base if part['kind'] == 'main' else '%s/%s' % (part['id'], base)


def item_key(part, base_id):
    return base_id if part['kind'] == 'main' else '%s/%s' % (part['id'], base_id)


def _same_rater(a, b):
    """Rater 1 of the comparison document = the format-3 Rater (the answer-quote 'not found' marker may differ)."""
    keys = ('verdict', 'type', 'quotes', 'reason', 'refs')
    return all(a.get(k) == b.get(k) for k in keys)


def _nf_without(nf, drop):
    return [x for x in nf if x not in drop]


# reference labels that are not guideline passages (the CDSS answer, the rubric's criteria, the patient record)
OTHER_PREFIXES = ('CDSS 답변', '채점 항목', '환자 기록')


def _pin_refs(refs, source, smap, stats):
    """'seg' on every guideline reference. A label without the '가이드라인 ' prefix that names none of the other sources
    (a report's shortened label such as 'Sec 9 text' or '가.2)가)(3)') is a guideline reference too."""
    for x in refs or []:
        lbl = x.get('label', '')
        if lbl.startswith(GUIDE_PREFIX):
            own = lbl[len(GUIDE_PREFIX):]
        elif lbl and not lbl.startswith(OTHER_PREFIXES):
            own = lbl
        else:
            continue
        seg = guideline.locate(x.get('quote', ''), source, own_label=own, smap=smap)
        x['seg'] = seg
        stats['found' if seg else 'not_found'] += 1


def _slim_rater(r):
    """The screen copy of a Rater judgment: without the raw quote string (the parsed quotes are kept)."""
    r = copy.deepcopy(r)
    r.pop('quotes_raw', None)
    return r


def _slim_audit(a):
    """The screen copy of an audit: references as parsed (refs), without the raw evidence strings."""
    a = copy.deepcopy(a)
    if isinstance(a.get('refs'), list):
        a.pop('evidence', None)
    return a


def build(man, models, units3, rc_units, expert_sources, problems, where):
    """units3 {key: parsed format-3 unit}, rc_units {key: parsed rater-comparison unit} (may be {}),
    expert_sources {element: {seg: {...}}} (cases/expert/gc_sources.json 'elements').
    Returns (gc_units {ukey: front-end unit}, parts [design parts], backend {units, parts, judges}, sources {element: map},
    stats) or None on error."""
    gc = man['gc']
    judges = gc['judges'] or {}
    doc_rater, doc_audits = judges.get('rater'), judges.get('audits') or []
    sel = gc['items_by_part']
    strata = ((gc.get('sampling') or {}).get('strata') or {})
    cgroups = gc.get('combo_groups') or {}   # {answer: [screen group of combination 1, 2, …]}; absent → group = combination
    gc_units, backend_units, parts, sources = {}, {}, [], {}
    stats = {'found': 0, 'not_found': 0}
    n_err = len(problems.errors)
    for p in gc['parts']:
        pid, kind = p['id'], p['kind']
        pj = p.get('judges') or {}
        want = sel.get(pid) or []
        if not want:
            problems.error(where, 'Part %s 에 고른 판정이 없습니다 (gc.items.%s) [empty-part]' % (pid, pid))
            continue
        if kind == 'main':
            show = [doc_audits.index(a) for a in pj.get('audits', doc_audits)]
        elif kind == 'audit_compare':
            show = [doc_audits.index(a) for a in pj['audits']]
        else:
            show = []
        if kind == 'rater_compare':
            if pj['raters'][0] != doc_rater:
                problems.error(where, 'Part %s 의 Rater 1 (%s) 이 보고서의 AI Rater (%s) 가 아닙니다 [rc-judges]' % (pid, pj['raters'][0], doc_rater))
                continue
        seq0 = p['sequences'][0]
        by_unit = {b: [] for b in seq0}
        for x in want:
            b = x['id'].split('|', 1)[0]
            if b not in by_unit:
                problems.error(where, 'gc.items.%s 의 판정 %s 이 Part %s 의 unit 에 없습니다 [item-not-in-part]' % (pid, x['id'], pid))
                continue
            by_unit[b].append(x)
        for b in seq0:
            if not by_unit[b]:
                problems.error(where, 'Part %s 의 %s 에 고른 판정이 없습니다 — sequences 에서 빼거나 판정을 고르세요 [empty-unit]' % (pid, b))
        for b in seq0:
            u3 = units3.get(b)
            if u3 is None:
                problems.error(where, 'Part %s: %s 의 채점·감사 보고서가 없습니다 [missing-gc-report]' % (pid, b))
                continue
            ukey = unit_key(p, b)
            rcu = rc_units.get(b) if kind == 'rater_compare' else None
            if kind == 'rater_compare' and rcu is None:
                problems.error(where, 'Part %s: %s 가 AI Rater 비교 자료(sources.gc_rater_compare)에 없습니다 [missing-rc-unit]' % (pid, b))
                continue
            if kind == 'rater_compare' and (rcu['judges']['r1'], rcu['judges']['r2'], rcu['judges']['audit']) != (
                    pj['raters'][0], pj['raters'][1], pj['audit']):
                problems.error(rcu['where'], 'AI Rater 비교 자료의 모델 (%s · %s, 감사 %s) 이 Part %s 의 judges 와 다릅니다 [rc-judges]' % (
                    rcu['judges']['r1'], rcu['judges']['r2'], rcu['judges']['audit'], pid))
                continue
            items, bitems, lines = [], [], {}
            for x in by_unit[b]:
                rec = u3['all'].get(x['id'])
                if rec is None:
                    problems.error(where, 'gc.items.%s 의 판정 %s 이 보고서에 없습니다 [unknown-gc-item]' % (pid, x['id']))
                    continue
                st = ((strata.get(pid) or {}).get(x.get('cell')) or {}).get(x.get('tier')) or {}
                iid = item_key(p, x['id'])
                grp = cgroups[b][rec['combo'] - 1] if b in cgroups and rec['combo'] <= len(cgroups[b]) else rec['combo']
                it = {
                    'id': iid, 'base_id': x['id'], 'unit': ukey, 'patient': rec['patient'], 'combo': rec['combo'], 'group': grp,
                    'question': rec['question'], 'question_text': rec['question_text'], 'element': rec['element'],
                    'title': rec['title'], 'criterion': rec['criterion'], 'source': copy.deepcopy(rec['source']),
                    'target_key': item_key(p, rec['target_key']),
                }
                bk = {
                    'id': iid, 'base_id': x['id'], 'unit': ukey, 'patient': rec['patient'], 'model': u3['model'], 'combo': rec['combo'],
                    'group': grp, 'question': rec['question'], 'element': rec['element'], 'title': rec['title'],
                    'target_key': it['target_key'],
                    'kind': kind, 'cell': x.get('cell'), 'tier': x.get('tier'), 'complexity': x.get('complexity'),
                    'stratum': '%s|%s' % (x.get('cell'), x.get('tier')) if x.get('cell') else None,
                    'stratum_N': st.get('N'), 'stratum_n': st.get('n'),
                }
                if kind == 'main':
                    aud = [_slim_audit(rec['audits'][k]) for k in show]
                    fin = [rec['finals'][k] for k in show]
                    drop = ['audit%d' % (k + 1) for k in range(len(rec['audits'])) if k not in show]
                    it.update({'rater': _slim_rater(rec['rater']), 'audits': aud, 'final': fin[0], 'finals': fin,
                               'basis': rec.get('basis', ''), 'nf': _nf_without(rec.get('nf') or [], drop)})
                    bk.update({'rater_verdict': rec['rater']['verdict'], 'audit_mark': aud[0]['mark'],
                               'audit_category': aud[0].get('category', ''), 'audit_corrected': aud[0].get('corrected'),
                               'final': fin[0], 'n_audits': len(aud)})
                    if len(aud) > 1:
                        bk.update({'audit2_mark': aud[1]['mark'], 'audit2_category': aud[1].get('category', ''),
                                   'audit2_corrected': aud[1].get('corrected'), 'final2': fin[1]})
                elif kind == 'audit_compare':
                    aud = [_slim_audit(rec['audits'][k]) for k in show]
                    fin = [rec['finals'][k] for k in show]
                    it.update({'rater': _slim_rater(rec['rater']), 'audits': aud, 'final': fin[0], 'finals': fin,
                               'left': x.get('left'), 'basis': rec.get('basis', ''), 'nf': list(rec.get('nf') or [])})
                    bk.update({'rater_verdict': rec['rater']['verdict'], 'left': x.get('left'), 'n_audits': 2,
                               'audit_mark': aud[0]['mark'], 'audit_category': aud[0].get('category', ''),
                               'audit_corrected': aud[0].get('corrected'), 'final': fin[0],
                               'audit2_mark': aud[1]['mark'], 'audit2_category': aud[1].get('category', ''),
                               'audit2_corrected': aud[1].get('corrected'), 'final2': fin[1]})
                else:   # rater_compare
                    pair = rcu['pairs'].get(x['id'])
                    if pair is None:
                        problems.error(rcu['where'], '판정 %s 이 AI Rater 비교 자료에 없습니다 [missing-rc-pair]' % x['id'])
                        continue
                    if not _same_rater(pair['r1']['rater'], rec['rater']) or pair['r1']['audit']['mark'] != rec['audits'][0]['mark'] \
                            or pair['r1']['audit'].get('corrected') != rec['audits'][0].get('corrected'):
                        problems.error('%s:%d' % (rcu['where'].rpartition(':')[0], pair['line']),
                                       '%s: 비교 자료의 Rater 1 판정·감사가 채점·감사 보고서와 다릅니다 [rc-r1-mismatch]' % x['id'])
                        continue
                    r2 = pair['r2']
                    nf1 = [n for n in (rec.get('nf') or []) if n in ('quotes', 'rater')]
                    it.update({'raters': [_slim_rater(rec['rater']), _slim_rater(r2['rater'])],
                               'rater_nf': [nf1, [n for n in r2['nf'] if n in ('quotes', 'rater')]],
                               'left': x.get('left'), 'basis': rec.get('basis', ''),
                               'nf': sorted(set(['r1_' + n for n in nf1] + ['r2_' + n for n in r2['nf'] if n in ('quotes', 'rater')]))})
                    a1, a2 = rec['audits'][0], r2['audit']
                    bk.update({'r1_verdict': rec['rater']['verdict'], 'r2_verdict': r2['rater']['verdict'], 'left': x.get('left'),
                               'r1_audit_mark': a1['mark'], 'r1_audit_corrected': a1.get('corrected'),
                               'r2_audit_mark': a2['mark'], 'r2_audit_corrected': a2.get('corrected'),
                               'final': rec['rater']['verdict']})
                    lines[iid] = {'row': pair['line'], 'element': pair['line'], 'question': pair['line']}
                # the element's guideline source: one map per element (the same for every patient)
                el = rec['element']
                smap = guideline.source_map(rec['source'], el, expert_sources, problems, where)
                if el in sources and sources[el]['_label'] != rec['source']['label'] + '\n' + rec['source']['quote']:
                    problems.error(where, '%s 의 가이드라인 출처가 환자·모델마다 다릅니다 [source-differs]' % el)
                sources.setdefault(el, dict(smap, _label=rec['source']['label'] + '\n' + rec['source']['quote']))
                refsets = []
                if 'rater' in it:
                    refsets.append(it['rater'].get('refs'))
                for r in it.get('raters') or []:
                    refsets.append(r.get('refs'))
                for a in it.get('audits') or []:
                    refsets.append(a.get('refs'))
                for refs in refsets:
                    _pin_refs(refs, rec['source'], smap, stats)
                if x.get('left') is not None:
                    it['left'] = x['left']
                if kind != 'rater_compare':
                    lines[iid] = (u3.get('lines') or {}).get(x['id'], {})
                items.append(it)
                bitems.append(bk)
            # run = the CDSS answer's run (every kind; the second Rater's identity stays in the manifest and the backend copy)
            gc_units[ukey] = {'key': ukey, 'out': b, 'part': pid, 'kind': kind, 'patient': u3['patient'], 'model': u3['model'],
                              'run': u3['run'],
                              'items': items, 'concordance_base': u3['conc'] if kind == 'main' else {},
                              '_where': rcu['where'] if rcu else u3['where'], '_lines': lines}
            backend_units[ukey] = {'key': ukey, 'out': b, 'part': pid, 'kind': kind, 'patient': u3['patient'], 'model': u3['model'],
                                   'concordance_base': gc_units[ukey]['concordance_base'], 'items': bitems}
        mpi = p.get('minutes_per_item') or gc['minutes_per_item']
        seqs = [[unit_key(p, b) for b in s] for s in p['sequences']]
        n_items = sum(len(gc_units[k]['items']) for k in seqs[0] if k in gc_units)
        parts.append({'id': pid, 'kind': kind, 'pilot': kind != 'main', 'label': p['label'], 'sequences': seqs,
                      'items': n_items, 'minutes_per_item': mpi, 'judges': pj})
    for el in sources:
        sources[el].pop('_label', None)
    if len(problems.errors) > n_err:
        return None
    return gc_units, parts, backend_units, sources, stats


def front_units(gc_units):
    """gc_units without the build-only keys (file locations for error messages)."""
    return {k: {kk: vv for kk, vv in u.items() if not kk.startswith('_')} for k, u in gc_units.items()}
