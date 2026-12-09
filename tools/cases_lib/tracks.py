"""GC tracks (set v6 and later): Parts of different kinds built on the same CDSS answers.

  kind 'main'           the AI Rater's judgment and the AI audit(s) named in the Part's judges.audits (v6: one audit) —
                        the GC instrument of the main evaluation (질문 1 Rater → AI 감사 → 질문 2 감사)
  kind 'rater_compare'  two AI Raters' judgments of the same rubric element side by side (Rater 1 = the format-3 documents'
                        Rater, Rater 2 = the rater-comparison document, cases/sources/gc/*rater_compare*.md). Each Rater's AI audit
                        is kept for the analysis (backend copy only) and is not shown.
  kind 'audit_compare'  the AI Rater's judgment and two AI audits side by side (format-3 audits 1 and 2)
  kind 'audit_check'    (set v7~) the main evaluation per CDSS answer: the physician picks one of the answer's drug combinations,
                        then checks that combination's judgments with the AI audit first (the Part's one audit, judges.audits).
                        The items of every combination are in the data (each with its 'combo'; no combination 'group'); the
                        selection (cases_lib/select_audit_check.py) gives each judgment its 'cell' and the stratum (answer ×
                        combination × cell) N/n. Built like 'main' plus kind, cell, stratum (= the cell id), stratum_N, stratum_n;
                        checked here against the reports: the cell, the Phase (gc.sampling.phases) and eligibility rule, at most
                        gc.sampling.audit_check objections (△/✗) and ✓ judgments per answer × combination, every combination of
                        every answer present, combo within the CDSS answer's combinations, the strata's N recomputed from the
                        Part documents (the frame) and n = the judgments taken; items sorted by combination, then reading order.
                        Screen items also get 'peers' (when non-empty): the other judgments of the same answer that the shown
                        audit's opinion or the AI Rater's reason cites (cases_lib/peers.py; display only, not in the backend
                        copy; a peer that is a screen item of the citing item's own combination = 'checked' + 'ordinal'); a cite
                        of a judgment the Part documents lack → [missing-peer].

Keys: a main (and audit_check) Part's unit is the answer's key (P051_claude); a comparison Part prefixes its Part id (RC/P051_claude), so one
answer can appear in several Parts with different judgments and the backend's item index stays unique. Item ids follow the same
rule (RC/P051_claude|C1|Q3.3-01); base_id is the judgment id in the source documents; 'out' names the CDSS answer
(T2D_DATA.outputs key) the unit shows. Identities (cases/models.json "ai_models") are recorded in the manifest and in the
backend copy only; the screen data uses positions: raters[0] / audits[0] = identity 1, raters[1] / audits[1] = identity 2,
'left' = the identity shown first (left on a wide screen, top on a phone) in side pattern 0.

Guideline references: GC_DATA.sources[element] = guideline.source_map (the element's source items and, per passage, its item);
every guideline reference gets 'seg' = the passage(s) its quote is taken from (guideline.locate).
"""
import copy

from . import gc_parse, gc_parse5, guideline, peers, select_audit_check, select_tracks

KINDS = ('main', 'rater_compare', 'audit_compare', 'audit_check')
PREFIXED = ('rater_compare', 'audit_compare')   # the comparison kinds = the pilot Parts (unit/item keys prefixed, 'left')
SHOWS_AUDITS = ('main', 'audit_check')           # the Rater's judgment + the Part's own audit(s) (judges.audits)
GUIDE_PREFIX = '가이드라인 '


def unit_key(part, base):
    return base if part['kind'] not in PREFIXED else '%s/%s' % (part['id'], base)


def item_key(part, base_id):
    return base_id if part['kind'] not in PREFIXED else '%s/%s' % (part['id'], base_id)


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


def _ev5_translate(it, translations, problems, where, stats):
    """Format 5: 'tr' (the Korean translation) on every English guideline evidence entry of the item's three blocks; a missing
    translation → [missing-translation] (translations {sha1 of the quote: {'en', 'ko'}}; None = the set has none → error too)."""
    blocks = [it['rater']] + [a for a in it.get('audits') or []] + [a['indep'] for a in it.get('audits') or [] if a.get('indep')]
    for b in blocks:
        for e in b.get('ev') or []:
            if e.get('kind') != 'guide':
                continue
            h = gc_parse5.sha1(e['quote'])
            t = (translations or {}).get(h)
            if not t or t.get('en') != e['quote'] or not str(t.get('ko', '')).strip():
                problems.error(where, '판정 %s: 가이드라인 근거 %s 의 국문 번역이 없습니다 (sha1 %s) [missing-translation]' % (it['id'], e['id'], h),
                               'cases/expert/gc_translations_v9.json 의 "quotes" 에 넣으세요')
                stats['not_found'] += 1
                continue
            e['tr'] = t['ko']
            stats['found'] += 1


def build(man, models, units3, rc_units, expert_sources, problems, where, n_combos=None, translations=None):
    """units3 {key: parsed format-3 unit}, rc_units {key: parsed rater-comparison unit} (may be {}),
    expert_sources {element: {seg: {...}}} (cases/expert/gc_sources.json 'elements'),
    n_combos {answer: number of drug combinations of its CDSS output} (audit_check Parts; None → gc_parse.MAX_COMBOS),
    translations {sha1 of a passage: {en, spans, ko}} (cases/expert/gc_translations.json 'passages', sets with
    gc.expert.translations, v8~; None = none): every passage of a shown element gets segs[k].tr = {s: spans, ko} (guideline.translation).
    Returns (gc_units {ukey: front-end unit}, parts [design parts], backend {units, parts, judges}, sources {element: map},
    stats) or None on error."""
    gc = man['gc']
    judges = gc['judges'] or {}
    doc_rater, doc_audits = judges.get('rater'), judges.get('audits') or []
    sel = gc['items_by_part']
    smp = gc.get('sampling') or {}
    strata = smp.get('strata') or {}
    cgroups = gc.get('combo_groups') or {}   # {answer: [screen group of combination 1, 2, …]}; absent → group = combination
    gc_units, backend_units, parts, sources = {}, {}, [], {}
    stats = {'found': 0, 'not_found': 0}
    ak_seen = {}   # audit_check: {(Part, answer, combination): {cell: n}} — the selection as built
    n_err = len(problems.errors)
    for p in gc['parts']:
        pid, kind = p['id'], p['kind']
        pj = p.get('judges') or {}
        want = sel.get(pid) or []
        if not want:
            problems.error(where, 'Part %s 에 고른 판정이 없습니다 (gc.items.%s) [empty-part]' % (pid, pid))
            continue
        if kind in SHOWS_AUDITS:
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
                iid = item_key(p, x['id'])
                if kind == 'audit_check':
                    st = _ak_check(p, b, x, rec, show[0], strata, ak_seen, n_combos, problems, where, smp)
                    if st is None:
                        continue
                    it = {
                        'id': iid, 'base_id': x['id'], 'unit': ukey, 'patient': rec['patient'], 'combo': rec['combo'],
                        'question': rec['question'], 'question_text': rec['question_text'], 'element': rec['element'],
                        'title': rec['title'], 'criterion': rec['criterion'], 'source': copy.deepcopy(rec['source']),
                        'target_key': item_key(p, rec['target_key']),
                    }
                    bk = {
                        'id': iid, 'base_id': x['id'], 'unit': ukey, 'patient': rec['patient'], 'model': u3['model'], 'combo': rec['combo'],
                        'question': rec['question'], 'element': rec['element'], 'title': rec['title'], 'target_key': it['target_key'],
                        'kind': kind, 'cell': x['cell'], 'tier': x.get('tier'), 'complexity': x.get('complexity'),
                        'stratum': x['cell'], 'stratum_N': st['N'], 'stratum_n': st['n'],
                    }
                else:
                    st = ((strata.get(pid) or {}).get(x.get('cell')) or {}).get(x.get('tier')) or {}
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
                if kind in SHOWS_AUDITS:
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
                if rec.get('fmt') == 5:
                    # format 5 (set v9~): every block cites its own evidence with its source and page — no element-level source map
                    # and no peers (the screen shows each block's evidence as written); the Korean translation of each English
                    # guideline quote (gc.expert.translations, keyed by the quote's sha1) is put on the entry as 'tr'
                    _ev5_translate(it, translations, problems, where, stats)
                    it.update({'kind': kind, 'cell': x['cell'], 'stratum': x['cell'], 'stratum_N': st['N'], 'stratum_n': st['n']})
                    lines[iid] = (u3.get('lines') or {}).get(x['id'], {})
                    items.append(it)
                    bitems.append(bk)
                    continue
                # the element's guideline source: one map per element (the same for every patient)
                el = rec['element']
                smap = guideline.source_map(rec['source'], el, expert_sources, problems, where)
                if el in sources and sources[el]['_label'] != rec['source']['label'] + '\n' + rec['source']['quote']:
                    problems.error(where, '%s 의 가이드라인 출처가 환자·모델마다 다릅니다 [source-differs]' % el)
                if el not in sources and translations is not None:
                    guideline.attach_translations(smap, rec['source'], el, translations, problems, where)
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
                if kind == 'audit_check':   # the selection's cell and stratum (answer × combination × cell) with its N / n
                    it.update({'kind': kind, 'cell': x['cell'], 'stratum': x['cell'], 'stratum_N': st['N'], 'stratum_n': st['n']})
                if kind != 'rater_compare':
                    lines[iid] = (u3.get('lines') or {}).get(x['id'], {})
                if kind == 'audit_check':   # the other judgments its audit opinion / AI Rater reason cites (display only)
                    pl, miss = peers.item_peers(it, b, u3['all'])
                    row = '%s:%s' % (u3['where'].rpartition(':')[0], lines[iid].get('row') or u3['where'].rpartition(':')[2])
                    for by, cite, cited in miss:    # (never 'pid': that is the Part id of the loop above)
                        problems.error(row, '판정 %s: %s 이 가리키는 판정 %s ("%s") 이 Part 문서에 없습니다 — 채점하지 않았거나 없는 조합·채점 항목 [missing-peer]' % (
                            x['id'], 'AI 감사 의견' if by == 'audit' else 'AI 채점의 판정 사유', cited, cite),
                            '감사 의견·판정 사유가 가리키는 조합·채점 항목을 확인하세요 (화면은 그 판정을 함께 보여 줍니다 — cases_lib/peers.py)')
                    if miss:
                        continue
                    if pl:
                        it['peers'] = pl
                        # blinding check (blinding.py): each cited judgment's own source lines (title / criterion / Rater)
                        lines[iid] = dict(lines[iid], peers=[(u3.get('lines') or {}).get(peers.peer_id(b, p['combo'], p['element']), {})
                                                             for p in pl])
                items.append(it)
                bitems.append(bk)
            if kind == 'audit_check':       # display order inside a chosen combination = reading order
                order = sorted(range(len(items)), key=lambda i: (items[i]['combo'], [int(v) for v in items[i]['question'].split('.')],
                                                                 items[i]['element']))
                items = [items[i] for i in order]
                bitems = [bitems[i] for i in order]
                # a cited judgment the physician also checks in that combination: 'checked' + its 'ordinal' (판정 n)
                peers.mark_checked(items)
            # run = the CDSS answer's run (every kind; the second Rater's identity stays in the manifest and the backend copy)
            gc_units[ukey] = {'key': ukey, 'out': b, 'part': pid, 'kind': kind, 'patient': u3['patient'], 'model': u3['model'],
                              'run': u3['run'],
                              'items': items, 'concordance_base': u3['conc'] if kind in SHOWS_AUDITS else {},
                              '_where': rcu['where'] if rcu else u3['where'], '_lines': lines}
            backend_units[ukey] = {'key': ukey, 'out': b, 'part': pid, 'kind': kind, 'patient': u3['patient'], 'model': u3['model'],
                                   'concordance_base': gc_units[ukey]['concordance_base'], 'items': bitems}
        mpi = p.get('minutes_per_item') or gc['minutes_per_item']
        seqs = [[unit_key(p, b) for b in s] for s in p['sequences']]
        n_items = sum(len(gc_units[k]['items']) for k in seqs[0] if k in gc_units)
        part = {'id': pid, 'kind': kind, 'pilot': kind in PREFIXED, 'label': p['label'], 'sequences': seqs,
                'items': n_items, 'minutes_per_item': mpi, 'judges': pj}
        if kind == 'audit_check':
            per = _ak_complete(p, seq0, ak_seen, n_combos, _ak_rule(gc), strata.get(pid) or {}, problems, where,
                               units3=units3, smp=smp, k=show[0] if show else 0)
            part['items_range'] = select_audit_check.counts_range(per)   # [fewest, most] judgments of a session
            part['choices'] = len(seq0)                                   # one combination choice per CDSS answer
        parts.append(part)
    for el in sources:
        sources[el].pop('_label', None)
    if len(problems.errors) > n_err:
        return None
    return gc_units, parts, backend_units, sources, stats


def front_units(gc_units):
    """gc_units without the build-only keys (file locations for error messages)."""
    return {k: {kk: vv for kk, vv in u.items() if not kk.startswith('_')} for k, u in gc_units.items()}


# ---------------------------------------------------------------------------------------------------------- audit_check (v7~)
def _ak_check(part, answer, x, rec, k, strata, seen, n_combos, problems, where, smp=None):
    """One selected judgment of an audit_check Part, checked against its report record: the combination is one of the CDSS
    answer's, the judgment is in the selection frame (smp = gc.sampling: its Phase is one of smp['phases'], it meets
    smp['eligible']), the declared cell is the record's cell under the Part's audit (k = its column), the stratum N/n is recorded.
    Counts it in seen. Returns its stratum {N, n} or None (error reported)."""
    pid = part['id']
    nc = (n_combos or {}).get(answer, gc_parse.MAX_COMBOS)
    if not 1 <= rec['combo'] <= nc:
        problems.error(where, 'gc.items.%s 의 판정 %s: 조합 %d 이 CDSS 답변 %s 의 조합(1–%d)이 아닙니다 [bad-combo]' % (
            pid, x['id'], rec['combo'], answer, nc))
        return None
    smp = smp or {}
    phases = smp.get('phases')
    if phases and select_tracks.phase(rec) not in phases:
        problems.error(where, 'gc.items.%s 의 판정 %s: Phase %d 은 고를 수 있는 Phase(gc.sampling.phases = %s)가 아닙니다 [bad-phase]' % (
            pid, x['id'], select_tracks.phase(rec), phases), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
        return None
    try:
        fits = select_tracks.eligible(rec, smp.get('eligible', 'all'))
    except ValueError:
        fits = True   # a malformed rule is reported by validate.py
    if not fits:
        problems.error(where, 'gc.items.%s 의 판정 %s: gc.sampling.eligible "%s" 을 만족하지 않습니다 [not-eligible]' % (
            pid, x['id'], smp.get('eligible')), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
        return None
    cell = select_audit_check.cell_of(rec, k, _ak_rule({'sampling': smp}))
    if x.get('cell') != cell:
        problems.error(where, 'gc.items.%s 의 판정 %s: cell "%s" 이 보고서와 다릅니다 (보고서로는 "%s") [cell-mismatch]' % (
            pid, x['id'], x.get('cell'), cell), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
        return None
    st = (((strata.get(pid) or {}).get(answer) or {}).get('C%d' % rec['combo']) or {}).get(cell)
    if not (isinstance(st, dict) and isinstance(st.get('N'), int) and isinstance(st.get('n'), int) and st['N'] >= st['n'] >= 1):
        problems.error(where, 'gc.items.%s 의 판정 %s: gc.sampling.strata.%s.%s.C%d.%s 에 N ≥ n ≥ 1 이 없습니다 [missing-stratum]' % (
            pid, x['id'], pid, answer, rec['combo'], cell), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
        return None
    c = seen.setdefault((pid, answer, rec['combo']), {})
    c[cell] = c.get(cell, 0) + 1
    return st


def _ak_rule(gc):
    """gc.sampling.audit_check with the PI's defaults (a malformed rule was already reported by validate.py)."""
    try:
        return select_audit_check.rule_of(gc.get('sampling') or {})
    except ValueError:
        return select_audit_check.DEFAULT_RULE


def _ak_complete(part, answers, seen, n_combos, rule, strata, problems, where, units3=None, smp=None, k=0):
    """After an audit_check Part's items: every combination of every answer has judgments, at most rule['objections'] objections
    (△/✗) and sum(rule['ok']) ✓ judgments each (fixed-number form, v8~: exactly min(total, frame) judgments, at most total ✓ and
    more objections only where the ✓ of the frame ran out), the strata's n (strata = gc.sampling.strata[Part]) = the judgments taken and,
    when units3 {answer: parsed format-3 unit} and smp (gc.sampling) are given, the strata's N = the judgments of each cell in the
    frame recomputed from the Part documents (select_audit_check.frame; k = the Part's audit column) — the analysis weights N/n.
    Returns {answer: {combination: n}}."""
    pid = part['id']
    max_ok = select_audit_check.max_ok(rule)
    per = {}
    for a in answers:
        per[a] = {}
        for c in range(1, (n_combos or {}).get(a, gc_parse.MAX_COMBOS) + 1):
            got = seen.get((pid, a, c)) or {}
            n = sum(got.values())
            per[a][c] = n
            fr = None
            if units3 is not None and smp is not None and a in units3:
                rec_st = (strata.get(a) or {}).get('C%d' % c) or {}
                try:
                    fr = select_audit_check.frame(units3[a], c, smp)
                except ValueError:
                    fr = None   # a malformed eligible rule is reported by validate.py
                if fr is not None and rule.get('total') and n != min(rule['total'], len(fr)):
                    problems.error(where, 'Part %s: %s 조합 %d 의 판정이 %d건입니다 — 규칙은 조합마다 %d건 (gc.sampling.audit_check.total) [wrong-count]' % (
                        pid, a, c, n, min(rule['total'], len(fr))), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
                if fr is not None:
                    want_n = {cell: 0 for cell in select_audit_check.cells_of_rule(rule)}
                    for r in fr:
                        want_n[select_audit_check.cell_of(r, k, rule)] += 1
                    badN = ['%s N %s (문서로는 %d)' % (cell, (rec_st.get(cell) or {}).get('N', '없음'), want_n[cell])
                            for cell in select_audit_check.cells_of_rule(rule)
                            if (rec_st.get(cell) or {}).get('N', 0 if cell not in rec_st else None) != want_n[cell]]
                    if badN:
                        problems.error(where, 'Part %s: %s 조합 %d 의 gc.sampling.strata N 이 Part 문서의 판정 수와 다릅니다: %s [stratum-N-mismatch]' % (
                            pid, a, c, ', '.join(badN)), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
            if not n:
                problems.error(where, 'Part %s: CDSS 답변 %s 의 조합 %d 에 고른 판정이 없습니다 — 평가자가 이 조합을 고르면 확인할 판정이 없습니다 [empty-combination]' % (
                    pid, a, c), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
                continue
            if select_audit_check.is_v9(rule):    # set v9~: every ✗ of the frame is taken (census); the count is checked above
                if fr is not None:
                    n_major = sum(1 for r in fr if select_audit_check.cell_of(r, k, rule) == 'major')
                    if got.get('major', 0) != min(n_major, rule['total']):
                        problems.error(where, 'Part %s: %s 조합 %d 의 ✗ 판정 %d건 중 %d건만 골랐습니다 — ✗ 는 모두 넣습니다 [major-not-census]' % (
                            pid, a, c, n_major, got.get('major', 0)), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
                rec_st = (strata.get(a) or {}).get('C%d' % c) or {}
                bad = sorted(cell for cell in set(got) | set(rec_st) if (rec_st.get(cell) or {}).get('n', 0) != got.get(cell, 0))
                if bad:
                    problems.error(where, 'Part %s: %s 조합 %d 의 gc.sampling.strata n 이 고른 판정 수와 다릅니다: %s [stratum-mismatch]' % (
                        pid, a, c, ', '.join(bad)), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
                continue
            obj = sum(v for cell, v in got.items() if cell in select_audit_check.OBJECTION_CELLS)
            ok = n - obj
            lim = rule['objections']
            if rule.get('total') and fr is not None:   # fixed number: ✓ that ran out are replaced by further objections
                lim = max(lim, rule['total'] - sum(1 for r in fr if select_audit_check.cell_of(r, k) in select_audit_check.OK_CELLS))
            if obj > lim:
                problems.error(where, 'Part %s: %s 조합 %d 의 이의(△/✗) 판정이 %d건입니다 (최대 %d건) [too-many-objections]' % (
                    pid, a, c, obj, lim))
            if ok > max_ok:
                problems.error(where, 'Part %s: %s 조합 %d 의 감사 ✓ 판정이 %d건입니다 (최대 %d건) [too-many-ok]' % (pid, a, c, ok, max_ok))
            rec_st = (strata.get(a) or {}).get('C%d' % c) or {}
            bad = sorted(cell for cell in set(got) | set(rec_st) if (rec_st.get(cell) or {}).get('n', 0) != got.get(cell, 0))
            if bad:
                problems.error(where, 'Part %s: %s 조합 %d 의 gc.sampling.strata n 이 고른 판정 수와 다릅니다: %s [stratum-mismatch]' % (
                    pid, a, c, ', '.join(bad)), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
    return per
