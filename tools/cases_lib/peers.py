"""Judgments a text cites ("peers"; set v7~, Part kind audit_check — display only).

In an audit_check Part the physician sees only the judgments of the one drug combination they chose. Some AI audit opinions
(and one AI Rater reason in v7) rest on ANOTHER judgment of the same CDSS answer: "같은 문구의 조합 1은 Rater도 Not met으로
판정했습니다" (the same rubric element in another combination) or "이미 Q3.8-11의 (가)로 감점되었습니다 … 다시 감점하지 않도록
정합니다" (another rubric element of the same combination). The screen shows a marker for every such cite that opens the cited
judgment (its AI Rater; when the cited judgment is one the physician checks in the same combination — 'checked', tracks.py — also
its AI audit's mark and the physician's own answer), so the physician can check the claim. Not in the backend copy; the build
refuses a cite of a judgment the Part documents do not have ([missing-peer], tracks.py).

Cites (cites(); the rules the golden list of 2026-12-05 was made with, extended by orchestrator decision D4b — the v7 output is
unchanged). A combination number k is one digit 1–9 NOT followed by '.' or a digit ('같은 조합 3.1이' = answer 3.1 of the same
combination, not combination 3; '조합 12' = no combination); a combination list = k with continuations '·' / ',' / '과' /
'와' / '및' + k' ('조합 2·3', '조합 1, 3', '조합 1과 3은', '조합 1 및 3', '조합 1과 2와 3'), each only when k' is followed by a
particle (은 는 의 도 에 을 를 와 과, 이 but not 이상 / 이하 / 이내, 가 but not 가지), a list mark (',' '·' ')'), the end of the text
or a space and a list word (모두 둘 각각 역시 또한 사이 간 중 및 와 과): a count or a unit after k' is not a combination
('조합 1과 2개', '조합 1과 2가지', '조합 1과 2 mg', '조합 1, 2주 뒤' = combination 1 only). Element ids are 'Q3.8-11'. Read left
to right, at each place the first that fits:
  1. '조합 <list>의 <elements>' (spaces optional; elements joined by '·' / ',' / '과' / '와' / '및': '조합 2의 Q3.8-11',
     '조합 2·3의 Q3.8-11', '조합 1과 3의 Q3.8-11', '조합 2의 Q3.8-11·Q3.8-13') → every (combination of the list, element);
  2. '<element>(조합 <list>)' (spaces optional) → (each combination of the list, that element) — no separate cite of the
     judgment's own element in that combination;
  3. '<element>' → (the judgment's own combination, that element) — also 'Q3.8-11의 감점 기준' (the pop-up shows that criterion);
  4. '조합 <list>' → (each combination of the list, the judgment's own element), except right before '의 Q<digit>'.
The judgment itself is never a cite: its own (combination, element) is skipped ('조합 3의 4.1' in a combination-3 judgment = its
own answer; 'Q3.8-15 감점 기준은' in a Q3.8-15 judgment). Order = the position of the cite in the text (inside one cite: by
combination, then the elements' order); de-duplicated by (combination, element), keeping the first cite. cite = the matched text.
"""
import functools
import re

# ASCII digits only ([0-9], not \d): the screen's copy of these rules (gc/gc.js peerCites) and the e2e's (tools/e2e_gc_v7.js
# citesOf) are JavaScript regular expressions, whose \d is ASCII; the three must read every text the same way (\s still differs
# for a few control / byte-order-mark characters that no text here contains; tools/fixtures/gc_peer_cites.json tests all three)
_N = r'[1-9](?![.0-9])'                             # a combination number (not 'k.x' = an answer, not '12')
_AND = r'\s*(?:와|과|및)\s*'                         # '조합 1과 3' / '조합 2와 3' / '조합 1 및 3'
# what must follow a continuation k' of a list: a particle, a list mark, the end of the text, or a space and a list word — so a
# count or a unit is not a combination ('조합 1과 2개' / '2가지' / '2 mg' / '조합 1, 2주' = 1 only; data review N1, 2026-12-05),
# while '조합 1과 2와 3은' / '조합 1, 2 및 3' / '조합 1·3 모두' go on. The first number k is not checked (as before).
_NEXT = r'(?=[은는의도에을를와과,·)]|이(?!상|하|내)|가(?!지)|\s+(?:모두|둘|각각|역시|또한|사이|간|중|및|와|과)|\s*$)'
_LIST = _N + r'(?:(?:\s*[·,]\s*|' + _AND + r')' + _N + _NEXT + r')*'
_EL = r'Q[0-9]\.[0-9]+-[0-9]+'
_ELS = _EL + r'(?:(?:\s*[·,]\s*|' + _AND + r')' + _EL + r')*'
CITE_RE = re.compile(
    r'조합\s*(?P<l1>' + _LIST + r')\s*의\s*(?P<e1>' + _ELS + r')'         # 1. 조합 2의 Q3.8-11 · 조합 2·3의 Q3.8-11 · …·Q3.8-13
    r'|(?P<e2>' + _EL + r')\s*\(\s*조합\s*(?P<l2>' + _LIST + r')\s*\)'    # 2. Q3.8-11(조합 2)
    r'|(?P<e3>' + _EL + r')'                                             # 3. Q3.8-11 (the judgment's own combination)
    r'|조합\s*(?P<l4>' + _LIST + r')')                                   # 4. 조합 2 · 조합 2·3 · 조합 1과 3 (its own element)
_THEN_ELEMENT = re.compile(r'\s*의\s*Q[0-9]')
BY = ('audit', 'rater')   # the shown audit's opinion (①), then the AI Rater's reason (②) = screen order


def cites(text, combo, element):
    """The judgments a text cites, as [{'combo', 'element', 'cite', 'pos'}] in text order (see the module docstring).
    combo / element = the citing judgment's own combination and rubric element."""
    text = str(text or '')
    hits = []
    for m in CITE_RE.finditer(text):
        if m.group('e1'):
            pairs = [(int(k), e) for k in re.findall(r'[1-9]', m.group('l1')) for e in re.findall(_EL, m.group('e1'))]
        elif m.group('e2'):
            pairs = [(int(k), m.group('e2')) for k in re.findall(r'[1-9]', m.group('l2'))]
        elif m.group('e3'):
            pairs = [(combo, m.group('e3'))]
        else:
            if _THEN_ELEMENT.match(text, m.end()):    # '조합 2의 Q3.8 …' (no element id after all): not a cite of the own element
                continue
            pairs = [(int(k), element) for k in re.findall(r'[1-9]', m.group('l4'))]
        for n, (c, e) in enumerate(pairs):
            if (c, e) != (combo, element):
                hits.append((m.start(), c, n, e, m.group(0)))
    hits.sort(key=lambda h: (h[0], h[1], h[2]))
    out, seen = [], set()
    for pos, c, _, e, cite in hits:
        if (c, e) in seen:
            continue
        seen.add((c, e))
        out.append({'combo': c, 'element': e, 'cite': cite, 'pos': pos})
    return out


def peer_id(answer, combo, element):
    return '%s|C%d|%s' % (answer, combo, element)


def item_peers(item, answer, records):
    """The 'peers' of one audit_check screen item (its shown audit = item['audits'][0], its AI Rater = item['rater']).
    records = every judgment of the answer in the Part documents (gc_parse unit['all']).
    Returns (peers, missing): peers = [{by, cite, combo, element, same_element, question, title, criterion,
    rater: {verdict, reason, quotes}}] (the audit's cites, then the Rater's), missing = [(by, cite, judgment id)].
    'checked' / 'ordinal' (a cited judgment the physician checks in the same combination) are added by mark_checked()."""
    texts = {'audit': ((item.get('audits') or [{}])[0] or {}).get('explanation', ''),
             'rater': (item.get('rater') or {}).get('reason', '')}
    out, missing = [], []
    for by in BY:
        for c in cites(texts[by], item['combo'], item['element']):
            pid = peer_id(answer, c['combo'], c['element'])
            rec = records.get(pid)
            if rec is None:
                missing.append((by, c['cite'], pid))
                continue
            r = rec['rater']
            out.append({'by': by, 'cite': c['cite'], 'combo': c['combo'], 'element': c['element'],
                        'same_element': c['element'] == item['element'], 'question': rec['question'], 'title': rec['title'],
                        'criterion': rec['criterion'],
                        'rater': {'verdict': r['verdict'], 'reason': r.get('reason', ''), 'quotes': list(r.get('quotes') or [])}})
    return out, missing


def _nat_cmp(a, b):
    """gc.js natCmp: digit runs compare as numbers ('Q3.4-06' < 'Q3.10-2'), everything else as text."""
    x, y = re.findall(r'[0-9]+|[^0-9]+', str(a or '')), re.findall(r'[0-9]+|[^0-9]+', str(b or ''))
    for p, q in zip(x, y):
        if p == q:
            continue
        if p[0] in '0123456789' and q[0] in '0123456789':
            return int(p) - int(q)
        return -1 if p < q else 1
    return len(x) - len(y)


def display_order(items, combo):
    """The indices of a CDSS answer's items of one combination in the order the screen shows them (gc.js akIdx: question →
    element → data order)."""
    idx = [i for i, it in enumerate(items) if it['combo'] == combo]
    return sorted(idx, key=functools.cmp_to_key(lambda a, b: _nat_cmp(items[a]['question'], items[b]['question'])
                                                 or _nat_cmp(items[a]['element'], items[b]['element']) or a - b))


def mark_checked(items):
    """items = the screen items of ONE CDSS answer of an audit_check Part. A peer that is itself one of these items in the
    citing item's own combination — a judgment the physician checks in the same session (one combination per answer is checked,
    so a peer in another combination never is) — gets 'checked': True and 'ordinal' = its place among that combination's
    judgments in display order (display_order: the n of 「판정 n」 on their screens). Returns the number of peers marked."""
    pos = {}
    for c in sorted({it['combo'] for it in items}):
        for n, i in enumerate(display_order(items, c)):
            pos[items[i]['id']] = (c, n + 1)
    marked = 0
    for it in items:
        for p in it.get('peers') or []:
            hit = pos.get(peer_id(it['unit'], p['combo'], p['element']))
            if hit and hit[0] == it['combo'] == p['combo']:
                p['checked'], p['ordinal'] = True, hit[1]
                marked += 1
    return marked
