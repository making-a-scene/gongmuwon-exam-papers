"""Build the public catalogue from immutable JSONL sources."""
import base64
import hashlib
import html
import json
import re
import subprocess
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'bank'
CHUNK_SIZE = 40
ALLOWED = re.compile(r'</?(p|br|div|table|tbody|thead|tr|td|th|sub|sup|u|i|b|strong|em|pre|code|span)(?=[\s/>])[^<>]*>', re.I)

def clean(value):
    pieces, start = [], 0
    for tag in ALLOWED.finditer(value):
        pieces.append(html.escape(html.unescape(value[start:tag.start()]), quote=False))
        name = tag[1].lower()
        attrs = ''
        if name in ('td', 'th') and not tag[0].startswith('</'):
            for key, n in re.findall(r"""\b(colspan|rowspan)\s*=\s*["']?(\d+)""", tag[0], re.I):
                attrs += f' {key.lower()}="{min(100, int(n))}"'
        pieces.append(f'</{name}>' if tag[0].startswith('</') else f'<{name}{attrs}>')
        start = tag.end()
    return ''.join(pieces) + html.escape(html.unescape(value[start:]), quote=False)

# The importer that produced the source sometimes put a whole Markdown table
# into one HTML row. Only restore rows when every delimiter agrees on width.
def restore_table(match):
    cells = re.findall(r'<th>(.*?)</th>', match[1], re.S)
    if '---' not in cells:
        return match[0]
    width = cells.index('---') - 1
    body = cells[2 * width + 1:]
    if (width < 1 or cells[width:2 * width + 1] != [''] + ['---'] * width
            or not body or len(body) % (width + 1) or any(body[::width + 1])):
        return match[0]
    head = ''.join(f'<th>{cell}</th>' for cell in cells[:width])
    rows = []
    for i in range(0, len(body), width + 1):
        row = ''.join(f'<td>{cell}</td>' for cell in body[i + 1:i + width + 1])
        rows.append(f'<tr>{row}</tr>')
    return '<table><thead><tr>' + head + '</tr></thead><tbody>' + ''.join(rows) + '</tbody></table>'


FORMULA = re.compile(r'\$([^$<>\n]+?)\$')
SINGLE_ROW = re.compile(r'<table><tr>((?:<th>(?:(?!</?th>|</?tr>).)*</th>)+)</tr></table>', re.S)

def render_blocks(blocks):
    expressions = {
        html.unescape(m[1]) for block in blocks for m in FORMULA.finditer(block['html'])
    }
    rendered = {}
    if expressions:
        proc = subprocess.run(['node', str(ROOT/'scripts/render-math.mjs')],
                              input=json.dumps(sorted(expressions)), text=True,
                              capture_output=True, check=True)
        rendered = json.loads(proc.stdout)
    for block in blocks:
        markup = SINGLE_ROW.sub(restore_table, block['html'])
        block['html'] = FORMULA.sub(lambda m: rendered.get(html.unescape(m[1]), m[0]), markup)

def write(name, value):
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

def build():
    (OUT / 'images').mkdir(parents=True, exist_ok=True)
    files = {unicodedata.normalize('NFC', p.stem): p for p in (ROOT/'data').glob('*.jsonl')}
    def rows(path):
        return [json.loads(x) for x in path.read_text(encoding='utf-8-sig').splitlines() if x.strip()]
    meta = rows(files.pop('전산직_문항분류'))
    classes = {r['문항ID']: r for r in meta}
    if len(classes) != len(meta):
        raise ValueError('분류 파일에 중복 문항ID가 있습니다.')
    seen, catalogue = set(), []
    def block(row, key):
        images = []
        for encoded in row.get(key+'-이미지', []):
            raw = base64.b64decode(encoded, validate=True)
            ext = 'png' if raw.startswith(b'\x89PNG') else 'jpg' if raw.startswith(b'\xff\xd8') else None
            if not ext: raise ValueError('지원하지 않는 이미지')
            path = 'images/'+hashlib.sha256(raw).hexdigest()+'.'+ext
            if not (OUT/path).exists(): (OUT/path).write_bytes(raw)
            images.append('/bank/'+path)
        return {'html':clean(row.get(key,'') or ''),'images':images}
    shared = {}
    for path in files.values():
        for row in rows(path):
            if row.get('공통지문ID') and (row.get('공통지문') or row.get('공통지문-이미지')):
                key = row['공통지문ID']
                passage = block(row, '공통지문')
                if key in shared and shared[key] != passage: raise ValueError(f'공통지문 불일치 {key}')
                shared[key] = passage
    for name, path in sorted(files.items()):
        batch = []
        for r in rows(path):
            id = r['문항ID']
            if id in seen:
                raise ValueError(f'원본 문항ID 중복 {id}')
            seen.add(id)
            m = classes[id]
            choices = [{**block(r, '선택'+str(i)), 'id':i} for i in range(1,6) if r.get('선택'+str(i)) or r.get('선택'+str(i)+'-이미지')]
            answers = [int(n) for n in str(r['정답']).split(',')]
            if not set(answers) <= {choice['id'] for choice in choices}:
                raise ValueError(f'선택지에 없는 정답 {id}')
            body = [block(r,k) for k in ('질문','지문','보조지문')]
            if r.get('공통지문ID'): body.insert(0, shared[r['공통지문ID']])
            # Conservative whitelist: simple short, standalone textual options only.
            simple = all(re.fullmatch(r'[가-힣A-Za-z ()·-]{1,55}',html.unescape(re.sub('<[^>]+>','',c['html'])).strip()) and not c['images'] for c in choices)
            refers = re.search(r'선지|선택지|보기|위의|아래의|모두|이상|이하|순서|앞의|뒤의|나머지|전부|[1-5]\s*번|[①-⑤]|번[째항]|above|below', ' '.join([b['html'] for b in body]+[c['html'] for c in choices]))
            chunk = f'q-{name}-{(len(batch) // CHUNK_SIZE)}.json'
            exam = r['시험명']
            region = '기타'
            if '지방' in exam:
                region = '지방직'
            elif '공개경쟁' in exam:
                region = '국가직'
            grade = next((g for g in ('7급', '9급') if g in exam + r['과목명']), '기타')
            catalogue.append(dict(
                id=id, subject=m['과목'], year=int(r['연도']), exam=exam,
                region=region, grade=grade, unit=m['대분류'], topic=m['세부분류'],
                keywords=m['본문키워드'], kind=m['유형추정'], group=m['동일내용그룹'] or id,
                image=m['이미지포함'], warning=r['경고'], title=m['질문요약'], chunk=chunk,
            ))
            batch.append(dict(
                id=id, body=body, choices=choices, answers=answers,
                safe=bool(simple and not refers and not any(b['images'] for b in body) and not r['경고']),
                book=r['책형'], number=r['문항번호'], source=r['정답출처'], figure=r['그림출처'],
            ))
        render_blocks([b for q in batch for b in q['body'] + q['choices']])
        for i in range(0, len(batch), CHUNK_SIZE):
            write(f'q-{name}-{i // CHUNK_SIZE}.json', batch[i:i + CHUNK_SIZE])
    if seen != set(classes):
        raise ValueError('원본과 분류 문항ID 집합이 다릅니다.')
    write('index.json', catalogue)
    print(f'{len(seen):,}문항 · {len(set(q["group"] for q in catalogue)):,}개 동일내용그룹 · 분류 매핑 완료')

if __name__ == '__main__': build()
