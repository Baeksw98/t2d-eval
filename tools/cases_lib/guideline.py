"""Guideline references down to the source item: which ADA 2026 Section / Recommendation / Table / Figure, ADA/EASD 2026
consensus part or HIRA 2026-117 clause a quoted guideline passage comes from (set v6 reference pop-ups).

A rubric element's source (format 3: '— 출처: <label> “<passage> … <passage> …”') names several source items in one label, e.g.
'ADA 2026 Table 9.2; Rec 9.10 (A); Sec 9 text; Sec 13 text; ADA/EASD 2026 Consensus (Table 1; text)', and its guideline text is
a list of verbatim passages joined by ' … '. The sources and criteria of an element are the same for every patient.

  items_of(label)          the label's source items, each with its document prefix ('Rec 9.10 (A)' → 'ADA 2026 Rec 9.10 (A)')
  item_info(item)          {s, doc, kind, sec, num, grade, sub} — what the pop-up shows (Section 9 · Recommendation 9.10, grade A)
  source_map(src, el, ex)  {items: [item_info], segs: [{i, c, how}]} — every passage's item (index into items) or, when the
                           source is uncertain, its candidate items c (never a guess)
  locate(quote, segs, …)   the passage(s) a reference quote is taken from (exact match after whitespace / quote-mark
                           normalisation; a quote may itself join several passages with ' … ')

Which item a passage belongs to: deterministic rules first —
  'single'     the label has one item;
  'rec'        the passage starts with its recommendation number ('9.10 For adults …') and exactly one item is that Rec;
  'consensus'  the passage starts with 'ADA/EASD 2026 consensus' and exactly one item is the consensus;
then the expert mapping (cases/expert/gc_sources.json: two independent expert passes + adjudication, written by the study
team; 'agreed' / 'adjudicated' = an item, 'uncertain' = candidates only). A mapping entry carries the passage's sha1 so a
changed source text is never matched to a stale mapping.
"""
import hashlib
import re

DOC_PREFIX = re.compile(r'^(ADA/EASD 2026 Consensus|ADA 2026|HIRA 2026-117|KDA 2025|KDIGO \d{4})\b')
SEP = ' … '


def items_of(label):
    """'ADA 2026 Table 9.2; Rec 9.10 (A); ADA/EASD 2026 Consensus (Table 1; text)' → the items, each with its document prefix.
    A ';' inside parentheses does not split (Consensus (Table 1; text)); Korean clause numbers such as 가.2)가)(3) never open a
    group (they close more than they open)."""
    pieces = [p.strip() for p in label.split(';')]
    out, cur = [], None
    for p in pieces:
        cur = p if cur is None else cur + '; ' + p
        if cur.count('(') - cur.count(')') <= 0:
            out.append(cur)
            cur = None
    if cur:
        out.append(cur)
    pref, full = None, []
    for it in out:
        m = DOC_PREFIX.match(it)
        if m:
            pref = m.group(1)
            full.append(it)
        else:
            full.append((pref + ' ' + it) if pref else it)
    return full


_ITEM_RES = [
    ('rec', re.compile(r'^ADA (\d{4}) Rec ((\d+)\.\d+[a-z]?(?:–[a-z])?) \(([A-E](?:/[A-E])?)\)$')),
    ('table', re.compile(r'^ADA (\d{4}) Table ((\d+)\.\d+)(?: \((.+)\))?$')),
    ('fig', re.compile(r'^ADA (\d{4}) Fig\. ((\d+)\.\d+)( legend)?$')),
    ('text', re.compile(r'^ADA (\d{4}) Sec (\d+) text(?: \((.+)\))?$')),
    ('consensus', re.compile(r'^ADA/EASD (\d{4}) Consensus(?: \((.+)\)| (Recommendations))?$')),
    ('hira', re.compile(r'^HIRA (\d{4}-\d+) (.+)$')),
    ('kda', re.compile(r'^KDA (\d{4}) (.+)$')),
    ('kdigo', re.compile(r'^KDIGO (\d{4}) (.+)$')),
]


def item_info(item):
    """One source item → {s, doc, kind, sec, num, grade, sub, year}. kind 'other' when the form is unknown (shown verbatim)."""
    for kind, rx in _ITEM_RES:
        m = rx.match(item)
        if not m:
            continue
        g = m.groups()
        if kind == 'rec':
            return {'s': item, 'doc': 'ada', 'year': g[0], 'kind': 'rec', 'sec': int(g[2]), 'num': g[1], 'grade': g[3], 'sub': ''}
        if kind == 'table':
            return {'s': item, 'doc': 'ada', 'year': g[0], 'kind': 'table', 'sec': int(g[2]), 'num': g[1], 'grade': '', 'sub': g[3] or ''}
        if kind == 'fig':
            return {'s': item, 'doc': 'ada', 'year': g[0], 'kind': 'fig', 'sec': int(g[2]), 'num': g[1], 'grade': '',
                    'sub': 'legend' if g[3] else ''}
        if kind == 'text':
            return {'s': item, 'doc': 'ada', 'year': g[0], 'kind': 'text', 'sec': int(g[1]), 'num': '', 'grade': '', 'sub': g[2] or ''}
        if kind == 'consensus':
            return {'s': item, 'doc': 'consensus', 'year': g[0], 'kind': 'consensus', 'sec': None, 'num': '', 'grade': '',
                    'sub': g[1] or g[2] or ''}
        return {'s': item, 'doc': kind, 'year': g[0], 'kind': 'clause', 'sec': None, 'num': g[1], 'grade': '', 'sub': ''}
    return {'s': item, 'doc': 'other', 'year': '', 'kind': 'other', 'sec': None, 'num': '', 'grade': '', 'sub': ''}


def norm(s):
    s = (s or '').replace('“', '"').replace('”', '"').replace('‘', "'").replace('’', "'")
    return re.sub(r'\s+', ' ', s).strip()


def seg_hash(text):
    return hashlib.sha1(norm(text).encode('utf-8')).hexdigest()[:12]


def segments_of(source):
    return source['quote'].split(SEP)


def rule_item(seg, items):
    """(item index, how) from the deterministic rules, or (None, None)."""
    if len(items) == 1:
        return 0, 'single'
    m = re.match(r'^(\d+\.\d+[a-z]?)\s', seg)
    if m:
        cand = [k for k, it in enumerate(items) if re.search(r'Rec ' + re.escape(m.group(1)) + r'\b', it)]
        if len(cand) == 1:
            return cand[0], 'rec'
    if re.match(r'^ADA/EASD 2026 consensus', seg, re.I):
        cand = [k for k, it in enumerate(items) if 'Consensus' in it]
        if len(cand) == 1:
            return cand[0], 'consensus'
    return None, None


def source_map(source, element, expert, problems=None, where=''):
    """{items: [item_info], segs: [{i, c, how}]}. expert = {element: {seg index (str): {item, candidates, basis, confidence, hash}}}.
    i = index into items (or None), c = candidate indices when uncertain, how = single / rec / consensus / agreed / adjudicated /
    uncertain / none."""
    items = items_of(source['label'])
    segs = segments_of(source)
    out = []
    ex = (expert or {}).get(element) or {}
    for k, seg in enumerate(segs):
        i, how = rule_item(seg, items)
        c = []
        if i is None:
            e = ex.get(str(k))
            if e and e.get('hash') and e['hash'] != seg_hash(seg):
                if problems is not None:
                    problems.error(where, '%s 원문 %d 의 출처 매핑이 지금 원문과 맞지 않습니다 (원문이 바뀜) [stale-source-map]' % (element, k),
                                   'cases/expert/gc_sources.json 을 다시 만드세요')
                e = None
            if e:
                if e.get('item') is not None:
                    if e['item'] not in items:
                        if problems is not None:
                            problems.error(where, '%s 원문 %d 의 출처 "%s" 가 이 항목의 출처 목록에 없습니다 [bad-source-map]' % (element, k, e['item']))
                    else:
                        i, how = items.index(e['item']), e.get('basis') or 'agreed'
                else:
                    c = [items.index(x) for x in (e.get('candidates') or []) if x in items]
                    how = 'uncertain'
            else:
                how = 'none'
        out.append({'i': i, 'c': c, 'how': how})
    return {'items': [item_info(it) for it in items], 'segs': out}


def locate(quote, source, own_label=None, smap=None):
    """Indices of the passage(s) of `source` the quote comes from ([] = not found in the element's guideline text).
    A part found in several passages (rare: a phrase repeated in two passages) is resolved, in this order, to the passage that
    also holds the quote's other parts, to the passage whose item is the reference's own (specific) label, then to the first."""
    segs = [norm(s) for s in segments_of(source)]
    parts = [p.strip() for p in norm(quote).split('…') if p.strip()]
    if not parts:
        return []
    hits = []
    for p in parts:
        h = [k for k, s in enumerate(segs) if p in s]
        if not h:
            return []
        hits.append(h)
    common = set(hits[0]).intersection(*[set(h) for h in hits[1:]])
    if len(common) == 1:
        return [common.pop()]
    if len(common) > 1:
        pick = sorted(common)
        if own_label and smap:
            own = [k for k in pick if smap['segs'][k]['i'] is not None and smap['items'][smap['segs'][k]['i']]['s'] == own_label]
            if len(own) == 1:
                return own
        return [pick[0]]
    return sorted(set(h[0] for h in hits))
