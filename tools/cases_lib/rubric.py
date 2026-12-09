"""The full scoring rubric of the shown elements (set v9~, gc.expert.rubric; the 「채점 기준 전체」 dialog of screen ak9).

The format-5 report names, in each AI block, only the condition the AI applied and the exemptions it considered. A reason or
audit opinion often argues with the element's other conditions, its other exemptions, its scope ('대상 2)') or a defined term
([현재 복용약]); the dialog shows them: element name, 적용 대상, every 감점 조건 (with examples), every 감점하지 않는 경우 (with
its scope and examples) and the definitions of the element's own terms. Closed by default; opened from the 「감점 근거」 panel
of ② and ③ (the same rubric for both — it is neither AI's evidence).

File (cases/expert/gc_rubric_v9.json, made from the confirmed rubric; its _comment says how):
  source   {file, version, commit, blob, confirmed}
  elements {Qx.y-nn: {name, applies, deduct [{label, text, examples}], exempt [{label, only_for [labels], text, examples}],
            terms [term]}}
  terms    {term: {text, src_sha1, orig?, edited?}}    text = screen wording; orig = the rubric's wording when edited

Checks (nothing written on error):
  [bad-rubric]       the file's shape
  [stale-term]       sha1(orig if edited else text) != src_sha1 (a definition changed without recording the original)
  [missing-rubric]   a shown element without an entry
  [missing-term]     an element's term without a definition
  [rubric-mismatch]  the element's name != the item title, or an AI block's 감점 조건 / 감점하지 않는 경우 (text, scope) differs
                     from the rubric's (after screen_text) — the dialog must show the same rubric the AIs applied
Output (GC_DATA.rubric): {elements: {el: {name, applies, deduct, exempt, terms}}, terms: {term: text}} for the shown elements
only; every text through gc_parse5.screen_text (as the AI blocks' conditions)."""
import hashlib

from .gc_parse5 import screen_text


def _sha1(s):
    return hashlib.sha1(s.encode('utf-8')).hexdigest()


def _scope(only_for):
    return ('·'.join(only_for) + '에만') if only_for else ''


def _blocks(it):
    """The AI blocks of a format-5 item: AI Rater, each audit (stage 2) and its stage-1 scoring."""
    out = [('AI 채점', it.get('rater') or {})]
    for k, a in enumerate(it.get('audits') or []):
        out.append(('AI 감사' if k == 0 else 'AI 감사 %d' % (k + 1), a))
        if a.get('indep'):
            out.append(('감사의 독립 채점', a['indep']))
    return out


def _shape_ok(doc):
    if not isinstance(doc, dict) or not isinstance(doc.get('elements'), dict) or not isinstance(doc.get('terms'), dict):
        return False
    for e in doc['elements'].values():
        if not isinstance(e, dict) or not isinstance(e.get('name'), str) or not isinstance(e.get('deduct'), list) \
                or not isinstance(e.get('exempt'), list) or not isinstance(e.get('terms', []), list):
            return False
        if not isinstance(e.get('applies', ''), str) or not all(isinstance(k, str) for k in e.get('terms', [])):
            return False
        for x in e['deduct'] + e['exempt']:
            if not isinstance(x, dict) or not isinstance(x.get('label'), str) or not isinstance(x.get('text'), str):
                return False
            for f in ('examples', 'only_for'):   # 문자열이면 글자마다 한 줄(예) · 한 범위가 되므로 목록만 (검토 결과 R9-9)
                v = x.get(f, [])
                if not isinstance(v, list) or not all(isinstance(y, str) for y in v):
                    return False
    return all(isinstance(t, dict) and isinstance(t.get('text'), str) and isinstance(t.get('src_sha1'), str)
               for t in doc['terms'].values())


def attach(units, doc, problems, where, path):
    """units = the screen units (tracks.front_units); doc = the rubric file; path = its repo path (messages).
    Returns GC_DATA.rubric, or None on error."""
    n0 = len(problems.errors)
    if not _shape_ok(doc):
        problems.error(path, '채점 기준 파일의 형식이 맞지 않습니다 — {"elements": {...}, "terms": {...}} [bad-rubric]')
        return None
    for t, v in doc['terms'].items():
        want = v.get('orig') if v.get('edited') else v['text']
        if not isinstance(want, str) or _sha1(want) != v['src_sha1']:
            problems.error(path, '용어 "%s" 의 정의가 원본(src_sha1)과 다릅니다 — 고친 문구는 "text" 에, 원문은 "orig" 에 두고 '
                                 '"edited": true 로 표시하세요 [stale-term]' % t)
    shown = {}
    for u in units.values():
        for it in u['items']:
            shown.setdefault(it['element'], []).append(it)
    E = doc['elements']
    for el in sorted(shown):
        e = E.get(el)
        if e is None:
            problems.error(where, '화면에 나오는 채점 항목 %s 가 채점 기준 파일(%s)에 없습니다 [missing-rubric]' % (el, path))
            continue
        for t in e.get('terms') or []:
            if t not in doc['terms']:
                problems.error(path, '%s 의 용어 "%s" 의 정의가 없습니다 [missing-term]' % (el, t))
        ded = {x['label']: screen_text(x['text']) for x in e['deduct']}
        exm = {x['label']: (screen_text(x['text']), _scope(x.get('only_for') or [])) for x in e['exempt']}
        for it in shown[el]:
            if it.get('title') != e['name']:
                problems.error(where, '%s: 판정의 항목 이름 "%s" 이 채점 기준의 이름 "%s" 과 다릅니다 [rubric-mismatch]' % (
                    it['id'], it.get('title'), e['name']))
            for who, b in _blocks(it):
                for c in b.get('conds') or []:
                    if ded.get(c['part']) != c['text']:
                        problems.error(where, '%s (%s): 감점 조건 %s 이 채점 기준 파일의 문구와 다릅니다 [rubric-mismatch]' % (
                            it['id'], who, c['part']))
                for c in b.get('exempts') or []:
                    if exm.get(c['no']) != (c['text'], c.get('scope') or ''):
                        problems.error(where, '%s (%s): 감점하지 않는 경우 %s (범위 "%s") 가 채점 기준 파일과 다릅니다 [rubric-mismatch]' % (
                            it['id'], who, c['no'], c.get('scope') or ''))
    if len(problems.errors) > n0:
        return None
    out_e, used = {}, []
    for el in sorted(shown):
        e = E[el]
        out_e[el] = {
            'name': e['name'],
            'applies': screen_text(e.get('applies') or ''),
            'deduct': [{'label': x['label'], 'text': screen_text(x['text']),
                        'examples': [screen_text(y) for y in x.get('examples') or []]} for x in e['deduct']],
            'exempt': [{'label': x['label'], 'only_for': list(x.get('only_for') or []), 'text': screen_text(x['text']),
                        'examples': [screen_text(y) for y in x.get('examples') or []]} for x in e['exempt']],
            'terms': list(e.get('terms') or []),
        }
        for t in e.get('terms') or []:
            if t not in used:
                used.append(t)
    return {'elements': out_e, 'terms': {t: screen_text(doc['terms'][t]['text']) for t in sorted(used)}}


def texts(r):
    """[(label, text)] of every string the dialog shows (the blinding check)."""
    out = []
    for el, e in (r or {}).get('elements', {}).items():
        out.append((el, e['name']))
        out.append((el, e['applies']))
        for x in e['deduct'] + e['exempt']:
            out.append((el, x['text']))
            out += [(el, y) for y in x['examples']]
    for t, s in (r or {}).get('terms', {}).items():
        out.append(('용어 ' + t, t))
        out.append(('용어 ' + t, s))
    return out
