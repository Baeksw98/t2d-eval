"""Judgments a text cites ("peers"; set v7~, Part kind audit_check — display only).

In an audit_check Part the physician sees only the judgments of the one drug combination they chose. Some AI audit opinions
(and one AI Rater reason in v7) rest on ANOTHER judgment of the same CDSS answer: "같은 문구의 조합 1은 Rater도 Not met으로
판정했습니다" (the same rubric element in another combination) or "이미 Q3.8-11의 (가)로 감점되었습니다 … 다시 감점하지 않도록
정합니다" (another rubric element of the same combination). The screen shows a marker for every such cite that opens the cited
judgment (its AI Rater only), so the physician can check the claim. Not in the backend copy; the build refuses a cite of a
judgment the Part documents do not have ([missing-peer], tracks.py).

Cites (cites(); the rules the golden list of 2026-12-05 was made with):
  element      'Q3.8-11', optionally preceded by '조합 k의 ' (spaces optional) → (combination k, else the item's own; that element);
               the item's own (combination, element) is skipped
  combination  '조합 k' NOT followed by '.' or a digit ('같은 조합 3.1이' = answer 3.1 of the same combination, not combination 3),
               with list continuations '·' / ',' + k' ('조합 2·3' = 2 and 3; '조합 1(…)·조합 3(…)' = two matches)
               → (combination k, the item's own element); a match directly followed by '의 Q<digit>' is an element cite (above),
               and k = the item's own combination is skipped ('조합 3의 4.1' in a combination-3 item = its own answer)
Order = the position of the cite in the text; de-duplicated by (combination, element), keeping the first cite.
"""
import re

ELEMENT_RE = re.compile(r'(?:조합\s*([1-9])\s*의\s*)?(Q\d\.\d+-\d+)')
COMBO_RE = re.compile(r'조합\s*([1-9])(?![.\d])((?:\s*[·,]\s*[1-9](?![.\d]))*)')
_THEN_ELEMENT = re.compile(r'\s*의\s*Q\d')
BY = ('audit', 'rater')   # the shown audit's opinion (①), then the AI Rater's reason (②) = screen order


def cites(text, combo, element):
    """The judgments a text cites, as [{'combo', 'element', 'cite', 'pos'}] in text order (see the module docstring).
    combo / element = the citing judgment's own combination and rubric element."""
    text = str(text or '')
    hits = []
    for m in ELEMENT_RE.finditer(text):
        c = int(m.group(1)) if m.group(1) else combo
        if (c, m.group(2)) != (combo, element):
            hits.append((m.start(), c, m.group(2), m.group(0)))
    for m in COMBO_RE.finditer(text):
        if _THEN_ELEMENT.match(text, m.end()):
            continue
        ks = [int(m.group(1))] + [int(x) for x in re.findall(r'[1-9]', m.group(2) or '')]
        for c in ks:
            if c != combo:
                hits.append((m.start(), c, element, m.group(0)))
    hits.sort(key=lambda h: (h[0], h[1], h[2]))
    out, seen = [], set()
    for pos, c, e, cite in hits:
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
    rater: {verdict, reason, quotes}}] (the audit's cites, then the Rater's), missing = [(by, cite, judgment id)]."""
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
