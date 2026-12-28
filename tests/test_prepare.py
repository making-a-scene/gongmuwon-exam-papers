import json,unittest
from scripts.prepare import clean,ROOT,OUT
class CatalogueTest(unittest.TestCase):
    def test_join(self):
        raw=[json.loads(row) for p in (ROOT/'data').glob('*.jsonl') for row in p.read_text().splitlines()]
        catalogue=json.loads((OUT/'index.json').read_text())
        self.assertEqual(len(catalogue),1833)
        self.assertEqual({r['문항ID'] for r in raw if '질문' in r},{q['id'] for q in catalogue})
        self.assertEqual(len({q['group'] for q in catalogue}),1701)
        self.assertEqual(sum(bool(q['warning']) for q in catalogue),94)
        self.assertTrue(all((OUT/q['chunk']).exists() for q in catalogue))
    def test_markup(self):
        self.assertEqual(clean('<pre>#include <stdio.h>\nif (a < b && c > d)</pre>'),'<pre>#include &lt;stdio.h&gt;\nif (a &lt; b &amp;&amp; c &gt; d)</pre>')
        self.assertEqual(clean('<td colspan="2" onclick="x">x<sup>2</sup></td>'),'<td colspan="2">x<sup>2</sup></td>')
        self.assertNotIn('<script>',clean('<script>alert(1)</script>'))
    def test_images(self):
        for f in OUT.glob('q-*.json'):
            for q in json.loads(f.read_text()):
                for b in q['body']+q['choices']:
                    for img in b['images']:
                        self.assertTrue((ROOT/'public'/img.lstrip('/')).is_file())
