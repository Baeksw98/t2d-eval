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
only; every text through gc_parse5.screen_text (as the AI blocks' conditions).

Set v10~ (the file has "method"; PI 2026-12-09 「누락된 부분들 그런것들은 다 넣고」): the dialog shows what the AI Rater and the
AI audit received for the element (the scoring material of their calls: rating.frame_parts = frame.question_md + element_md(
applies_refs=False, sheet=…) + glossary_md(refs=False)), the rubric's general rules and the two AIs' instructions (method).
File (cases/expert/gc_rubric_v10.json):
  elements[el] + q, kind, strength, src (근거 종류 · 강도 · 출처), purpose {text, src_sha1, orig?, edited?}, elsewhere [{text, to}],
               every deduct / exempt part + refs [{id, doc, loc, page, en} (guideline) | {id, doc, note {text, src_sha1, orig?, edited?}}]
  questions {q: {title, phase, basis, scope (each {text, src_sha1, ...}), elsewhere [{text, src_sha1, ...}]}}
  rules [{text, src_sha1, orig?, edited?}]       the rubric's general rules (numbered 1… on screen)
  method {rater|audit: [[heading, [{text, orig [prompt fragments]}]]]}   the AIs' instructions in screen words (the generator checks
               every orig fragment against the prompt source; method_source names the commit and constants)
  names {id: name}, terms {term: {text, src_sha1, orig?, edited?, en}}
Sheet file (gc.expert.sheet, cases/expert/gc_sheet_v10.json): items {item id: {text, src_sha1}} — the scoring sheet's reason for
putting the element on this patient × combination (the calls' **채점표의 적용 근거**).
Translations (gc.expert.translations 'quotes' {sha1(en): {en, ko}}): every guideline reference's Korean text.
Extra checks: [stale-term] also for rules, question texts, purposes, notes and sheet reasons; [missing-translation]; [missing-sheet];
[missing-term] every [term] in the dialog's texts (not the method) and, recursively, in the definitions it shows; [missing-name] every
element id in the shown judgments' AI texts and in the dialog's texts; [missing-question]; [bad-rubric] the shape, an elsewhere
target that is neither an element nor a question.
Output (GC_DATA.rubric) adds: elements[el].{q, kind, strength, src, purpose, elsewhere [text], tmore}, refs on every part as
{id, doc, loc, page, k} (k = key of quotes) or {id, doc, note}; quotes {k: {en, ko}}; questions {q: {title, phase, basis, scope,
elsewhere [text]}}; rules [text]; method {rater|audit: [[heading, [text]]]}; names {id: name}; terms {term: text} (the closure);
terms_en {term: en}; sheet {item id: text}. Every text through gc_parse5.screen_text."""
import hashlib
import re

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
    srcd = lambda t: isinstance(t, dict) and isinstance(t.get('text'), str) and isinstance(t.get('src_sha1'), str)
    if not all(srcd(t) for t in doc['terms'].values()):
        return False
    if not _full(doc):
        return True
    return not _full_shape_problems(doc)


def _full(doc):
    """Set v10~ rubric file (what the AIs received + the general rules + their instructions)."""
    return isinstance(doc, dict) and 'method' in doc


def _why(doc):
    try:
        return _full_shape_problems(doc) or '?'
    except Exception:   # a shape so broken that the walk itself fails
        return '?'


def _src(t):
    return isinstance(t, dict) and isinstance(t.get('text'), str) and isinstance(t.get('src_sha1'), str)


def _full_shape_problems(doc):
    """[] or the first shape problem of a v10~ file (a readable phrase)."""
    if not isinstance(doc.get('rules'), list) or not all(_src(r) for r in doc['rules']):
        return 'rules'
    if not isinstance(doc.get('questions'), dict):
        return 'questions'
    for q, v in doc['questions'].items():
        if not isinstance(v, dict) or not isinstance(v.get('title'), str) or not isinstance(v.get('phase'), str) \
                or not _src(v.get('basis')) or not _src(v.get('scope')) or not isinstance(v.get('elsewhere'), list) \
                or not all(_src(x) for x in v['elsewhere']):
            return 'questions.' + q
    if not isinstance(doc.get('names'), dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in doc['names'].items()):
        return 'names'
    if not all(isinstance(v.get('en', ''), str) for v in doc['terms'].values()):
        return 'terms.en'
    m = doc.get('method')
    if not isinstance(m, dict) or sorted(m) != ['audit', 'rater']:
        return 'method'
    for who, secs in m.items():
        if not isinstance(secs, list) or not secs:
            return 'method.' + who
        for sec in secs:
            if not (isinstance(sec, list) and len(sec) == 2 and isinstance(sec[0], str) and isinstance(sec[1], list) and sec[1]):
                return 'method.' + who
            for ln in sec[1]:
                if not isinstance(ln, dict) or not isinstance(ln.get('text'), str) or not ln['text'].strip() \
                        or not isinstance(ln.get('orig'), list) or not ln['orig'] or not all(isinstance(o, str) for o in ln['orig']):
                    return 'method.%s.%s' % (who, sec[0])
    for el, e in doc['elements'].items():
        for f in ('q', 'kind', 'strength', 'src'):
            if not isinstance(e.get(f), str):
                return '%s.%s' % (el, f)
        if not _src(e.get('purpose')) or not isinstance(e.get('elsewhere'), list):
            return el
        for x in e['elsewhere']:
            if not isinstance(x, dict) or not isinstance(x.get('text'), str) or not isinstance(x.get('to', []), list) \
                    or not all(isinstance(y, str) for y in x.get('to', [])):
                return el + '.elsewhere'
        for x in e['deduct'] + e['exempt']:
            if not isinstance(x.get('refs'), list):
                return '%s %s refs' % (el, x['label'])
            for r in x['refs']:
                ok = isinstance(r, dict) and isinstance(r.get('id'), str) and isinstance(r.get('doc'), str)
                if ok and 'note' in r:
                    ok = _src(r['note'])
                elif ok:
                    ok = all(isinstance(r.get(f), str) for f in ('loc', 'en')) and isinstance(r.get('page', ''), str)
                if not ok:
                    return '%s %s refs' % (el, x['label'])
    return ''


_BR = re.compile(r'\[([^\[\]]{1,60})\]')
_ID = re.compile(r'Q\d\.\d-\d\d')


def _strings(o, out):
    if isinstance(o, str):
        out.append(o)
    elif isinstance(o, list):
        for x in o:
            _strings(x, out)
    elif isinstance(o, dict):
        for x in o.values():
            _strings(x, out)
    return out


def _el_texts(e):
    """The texts of one element's dialog (before screen_text) that may use [terms] and element ids, in screen order."""
    out = [(e.get('purpose') or {}).get('text') or '', e.get('applies') or '']
    for x in e['deduct'] + e['exempt']:
        out.append(x['text'])
        out += list(x.get('examples') or [])
        out += [r['note']['text'] for r in x.get('refs') or [] if 'note' in r]
    out += [x['text'] for x in e.get('elsewhere') or []]
    return out


def _q_texts(q):
    return [q['basis']['text'], q['scope']['text']] + [x['text'] for x in q['elsewhere']]


_DOC_NOTE = {'calibration': '채점 원칙', 'record': '환자 기록', 'label': '국내 허가사항'}


def attach(units, doc, problems, where, path, translations=None, sheet=None, sheet_path=''):
    """units = the screen units (tracks.front_units); doc = the rubric file; path = its repo path (messages); v10~: translations
    {sha1(en): {en, ko}} (gc.expert.translations 'quotes'), sheet = the sheet file, sheet_path its repo path.
    Returns GC_DATA.rubric, or None on error."""
    n0 = len(problems.errors)
    if not _shape_ok(doc):
        problems.error(path, '채점 기준 파일의 형식이 맞지 않습니다 — {"elements": {...}, "terms": {...}}%s [bad-rubric]' % (
            (' (' + _why(doc) + ')') if _full(doc) else ''))
        return None
    full = _full(doc)
    srcs = [('용어 "%s" 의 정의' % t, v) for t, v in doc['terms'].items()]
    if full:
        srcs += [('일반 원칙 %d' % (k + 1), v) for k, v in enumerate(doc['rules'])]
        for q, v in sorted(doc['questions'].items()):
            srcs += [('문항 %s 의 근거로 보는 답' % q, v['basis']), ('문항 %s 의 범위' % q, v['scope'])]
            srcs += [('문항 %s 의 다른 문항에서 판단 %d' % (q, k + 1), x) for k, x in enumerate(v['elsewhere'])]
        for el, e in sorted(doc['elements'].items()):
            srcs.append(('%s 의 목적' % el, e['purpose']))
            for x in e['deduct'] + e['exempt']:
                srcs += [('%s 근거 %s' % (el, r['id']), r['note']) for r in x['refs'] if 'note' in r]
    for what, v in srcs:
        want = v.get('orig') if v.get('edited') else v['text']
        if not isinstance(want, str) or _sha1(want) != v['src_sha1']:
            problems.error(path, '%s 가 원본(src_sha1)과 다릅니다 — 고친 문구는 "text" 에, 원문은 "orig" 에 두고 '
                                 '"edited": true 로 표시하세요 [stale-term]' % what)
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
        if full:
            if e['q'] not in doc['questions']:
                problems.error(path, '%s 의 문항 %s 의 근거가 없습니다 [missing-question]' % (el, e['q']))
            for x in e['elsewhere']:
                for y in x.get('to') or []:
                    if y not in doc['names'] and y not in doc['questions'] and not re.match(r'^Q\d\.\d$', y):
                        problems.error(path, '%s 의 다른 항목에서 판단 대상 %s 가 항목도 문항도 아닙니다 [bad-rubric]' % (el, y))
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
    if full:
        return _attach_full(doc, E, shown, problems, path, where, n0, translations, sheet, sheet_path)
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


def _attach_full(doc, E, shown, problems, path, where, n0, translations, sheet, sheet_path):
    """Set v10~: the dialog of every shown element (what the AIs received), its question, the general rules, the AIs' instructions,
    the closed term list, the names of the elements the shown texts name and the sheet's reason of every shown judgment."""
    Q = doc['questions']
    st = screen_text
    rules = [st(r['text']) for r in doc['rules']]
    seed = []
    for r in rules:
        seed += [b for b in _BR.findall(r) if b not in seed]
    # the sheet's reasons (per judgment)
    sh_items = (sheet or {}).get('items') if isinstance(sheet, dict) else None
    if not isinstance(sh_items, dict):
        problems.error(sheet_path or where, '채점표 파일(gc.expert.sheet)이 없거나 형식이 맞지 않습니다 — {"items": {판정 id: {text, src_sha1}}} [bad-rubric]')
        return None
    sheet_out = {}
    for el in sorted(shown):
        for it in shown[el]:
            v = sh_items.get(it['id'])
            if not _src(v):
                problems.error(sheet_path, '판정 %s 의 채점표 적용 근거가 없습니다 [missing-sheet]' % it['id'])
                continue
            if _sha1(v.get('orig') if v.get('edited') else v['text']) != v['src_sha1']:
                problems.error(sheet_path, '판정 %s 의 채점표 적용 근거가 원본(src_sha1)과 다릅니다 [stale-term]' % it['id'])
                continue
            sheet_out[it['id']] = st(v['text'])
    # the guideline quotes (deduplicated) with their Korean translation
    quotes, missing = {}, 0

    def ref_out(el, r):
        nonlocal missing
        if 'note' in r:
            return {'id': r['id'], 'doc': _DOC_NOTE.get(r['doc'], r['doc']), 'note': st(r['note']['text'])}
        k = _sha1(r['en'])
        t = (translations or {}).get(k)
        if not t and re.search('[가-힣]', r['en']):   # a Korean source (HIRA 요양급여 기준): shown once, as it is (set v11~)
            t = {'en': r['en'], 'ko': r['en']}
        if not t or t.get('en') != r['en'] or not str(t.get('ko', '')).strip():
            missing += 1
            problems.error(path, '%s 근거 %s (%s %s) 의 국문 번역이 없습니다 (sha1 %s) [missing-translation]' % (el, r['id'], r['doc'], r['loc'], k),
                           'gc.expert.translations 의 "quotes" 에 넣으세요')
            return None
        quotes[k[:12]] = {'en': r['en'], 'ko': t['ko'].strip()}
        o = {'id': r['id'], 'doc': r['doc'], 'loc': r['loc'], 'k': k[:12]}
        if r.get('page'):
            o['page'] = r['page']
        return o
    out_e, qs, all_terms, ids = {}, {}, set(), set()
    for el in sorted(shown):
        e = E[el]
        q = Q[e['q']]
        qs[e['q']] = {'title': st(q['title']), 'phase': q['phase'], 'basis': st(q['basis']['text']), 'scope': st(q['scope']['text']),
                      'elsewhere': [st(x['text']) for x in q['elsewhere']]}
        txt = [st(x) for x in _el_texts(e) + _q_texts(q)] + [sheet_out.get(it['id'], '') for it in shown[el]]
        direct = list(e.get('terms') or [])
        for x in txt:
            direct += [b for b in _BR.findall(x) if b not in direct]
        closure, stack = set(direct) | set(seed), list(set(direct) | set(seed))
        while stack:
            t = stack.pop()
            if t not in doc['terms']:
                problems.error(path, '%s 의 채점 기준 창에 나오는 용어 "%s" 의 정의가 없습니다 [missing-term]' % (el, t))
                continue
            for b in _BR.findall(st(doc['terms'][t]['text'])):
                if b not in closure:
                    closure.add(b)
                    stack.append(b)
        all_terms |= closure
        for x in txt:
            ids.update(_ID.findall(x))
        part = lambda x, ex: dict({'label': x['label'], 'text': st(x['text']), 'examples': [st(y) for y in x.get('examples') or []],
                                   'refs': [o for o in (ref_out(el, r) for r in x['refs']) if o]}, **ex)
        out_e[el] = {
            'name': e['name'], 'q': e['q'], 'kind': e['kind'], 'strength': e['strength'], 'src': e['src'],
            'purpose': st(e['purpose']['text']),
            'applies': st(e.get('applies') or ''),
            'deduct': [part(x, {}) for x in e['deduct']],
            'exempt': [part(x, {'only_for': list(x.get('only_for') or [])}) for x in e['exempt']],
            'elsewhere': [st(x['text']) for x in e['elsewhere']],
            'terms': direct,
            'tmore': sorted(t for t in closure if t not in direct),
        }
    for r in rules:
        ids.update(_ID.findall(r))
    for t in all_terms:
        if t in doc['terms']:
            ids.update(_ID.findall(st(doc['terms'][t]['text'])))
    for its in shown.values():   # the AI texts of the shown judgments (reasons, conditions, opinions, faults, evidence)
        for it in its:
            for x in _strings([it.get('rater'), it.get('audits')], []):
                ids.update(_ID.findall(x))
    for i in sorted(ids):
        if i not in doc['names']:
            problems.error(path if i not in shown else where, '항목 번호 %s 가 화면에 나오는데 그 이름이 names 에 없습니다 [missing-name]' % i)
    method = {w: [[st(h), [st(ln['text']) for ln in lines]] for h, lines in doc['method'][w]] for w in ('rater', 'audit')}
    if len(problems.errors) > n0:
        return None
    return {'elements': out_e, 'quotes': dict(sorted(quotes.items())),
            'terms': {t: st(doc['terms'][t]['text']) for t in sorted(all_terms)},
            'terms_en': {t: doc['terms'][t]['en'] for t in sorted(all_terms) if doc['terms'][t].get('en')},
            'questions': dict(sorted(qs.items())), 'rules': rules, 'method': method,
            'names': {i: doc['names'][i] for i in sorted(ids)}, 'sheet': dict(sorted(sheet_out.items()))}


def texts(r):
    """[(label, text)] of every string the dialog shows (the blinding check)."""
    out = []
    r = r or {}
    for el, e in r.get('elements', {}).items():
        out.append((el, e['name']))
        out.append((el, e['applies']))
        for f in ('kind', 'strength', 'src', 'purpose'):
            if f in e:
                out.append((el + ' ' + f, e[f]))
        for x in e['deduct'] + e['exempt']:
            out.append((el, x['text']))
            out += [(el, y) for y in x['examples']]
            for o in x.get('refs') or []:
                out.append(('%s 근거 %s' % (el, o['id']), ' '.join(str(o.get(f, '')) for f in ('doc', 'loc', 'page', 'note'))))
        out += [(el + ' 다른 항목에서 판단', y) for y in e.get('elsewhere') or []]
    for k, v in r.get('quotes', {}).items():
        out += [('근거 원문 ' + k, v['en']), ('근거 번역 ' + k, v['ko'])]
    for t, s in r.get('terms', {}).items():
        out.append(('용어 ' + t, t))
        out.append(('용어 ' + t, s))
    for t, s in r.get('terms_en', {}).items():
        out.append(('용어 영문 ' + t, s))
    for q, v in r.get('questions', {}).items():
        if isinstance(v, str):
            out.append(('문항 근거 ' + q, v))
            continue
        out += [('문항 %s %s' % (q, f), v[f]) for f in ('title', 'phase', 'basis', 'scope')]
        out += [('문항 %s 다른 문항에서 판단' % q, y) for y in v['elsewhere']]
    for k, s in enumerate(r.get('rules') or []):
        out.append(('일반 원칙 %d' % (k + 1), s))
    for w, secs in (r.get('method') or {}).items():
        for h, lines in secs:
            out.append(('AI 지시 %s' % w, h))
            out += [('AI 지시 %s · %s' % (w, h), y) for y in lines]
    for i, s in r.get('names', {}).items():
        out.append(('항목 이름 ' + i, s))
    for i, s in r.get('sheet', {}).items():
        out.append(('채점표 적용 근거 ' + i, s))
    return out
