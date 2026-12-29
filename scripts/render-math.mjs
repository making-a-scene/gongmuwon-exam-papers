// Emit native MathML at build time, including for offline clients.
import { readFileSync } from 'node:fs'
import katex from 'katex'

const output = {}
for (const source of JSON.parse(readFileSync(0, 'utf8'))) {
  // Some relational algebra transcriptions omit braces around an entire
  // attribute list or predicate before the opening relation parenthesis.
  const tex = source.replace(/([πσ])_([^{}()]+?)\s*\(/gu, '$1_{$2}(')
  try {
    output[source] = katex.renderToString(tex, {
      output: 'mathml',
      trust: false,
      throwOnError: true,
      strict: 'ignore',
    })
  } catch {
    // Preserve the original text when the source does not parse as math.
  }
}
process.stdout.write(JSON.stringify(output))
