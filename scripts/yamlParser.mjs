import fs from 'node:fs/promises';

/**
 * Strips trailing YAML comments (# ...) outside single/double quotes.
 */
function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\' && quote === '"') {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitInlineItems(inner) {
  const items = [];
  let current = '';
  let quote = null;
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && quote === '"') {
        i += 1;
        if (i < inner.length) current += inner[i];
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '[') depth += 1;
    else if (ch === ']') depth -= 1;
    if (ch === ',' && depth === 0) {
      items.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim().length > 0) {
    items.push(current.trim());
  }
  return items;
}

function parseScalar(raw, filename, lineNum) {
  const val = raw.trim();
  if (val === '' || val === 'null' || val === '~') return null;
  if (val === 'true') return true;
  if (val === 'false') return false;

  if (val.startsWith('[') && val.endsWith(']')) {
    const inner = val.slice(1, -1).trim();
    if (!inner) return [];
    return splitInlineItems(inner).map((item) => parseScalar(item, filename, lineNum));
  }

  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    const quote = val[0];
    const body = val.slice(1, -1);
    return quote === '"' ? body.replace(/\\(.)/g, '$1') : body.replace(/''/g, "'");
  }

  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(val)) {
    const num = Number(val);
    if (!Number.isNaN(num)) return num;
  }

  return val;
}

function findKeyValueSeparator(content) {
  let quote = null;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ':' && (i === content.length - 1 || /\s/.test(content[i + 1]))) {
      return i;
    }
  }
  return -1;
}

/**
 * Minimal strict YAML parser for balance & visual configuration files.
 * Supports nested maps, block/inline arrays, numbers, booleans, strings, and comments.
 */
export function parseYaml(source, filename = '<yaml>') {
  const lines = [];
  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  for (let idx = 0; idx < rawLines.length; idx++) {
    const stripped = stripComment(rawLines[idx]);
    if (stripped.trim().length === 0) continue;
    const indentMatch = stripped.match(/^( *)/);
    const indent = indentMatch ? indentMatch[1].length : 0;
    if (stripped.startsWith('\t')) {
      throw new Error(`YAML syntax error in ${filename}:${idx + 1}: tabs are not allowed for indentation`);
    }
    lines.push({ indent, text: stripped.trim(), lineNum: idx + 1 });
  }

  let cursor = 0;

  function parseBlock(expectedIndent) {
    if (cursor >= lines.length) return {};
    const first = lines[cursor];
    if (first.text.startsWith('- ') || first.text === '-') {
      return parseList(expectedIndent);
    }
    return parseMap(expectedIndent);
  }

  function parseList(listIndent) {
    const list = [];
    while (cursor < lines.length && lines[cursor].indent === listIndent) {
      const entry = lines[cursor];
      if (!(entry.text.startsWith('- ') || entry.text === '-')) break;
      cursor += 1;
      const rest = entry.text.slice(1).trim();
      if (rest.length === 0) {
        if (cursor < lines.length && lines[cursor].indent > listIndent) {
          list.push(parseBlock(lines[cursor].indent));
        } else {
          list.push(null);
        }
      } else {
        list.push(parseScalar(rest, filename, entry.lineNum));
      }
    }
    return list;
  }

  function parseMap(mapIndent) {
    const obj = {};
    while (cursor < lines.length && lines[cursor].indent === mapIndent) {
      const entry = lines[cursor];
      if (entry.text.startsWith('- ')) break;
      const sep = findKeyValueSeparator(entry.text);
      if (sep === -1) {
        throw new Error(`YAML syntax error in ${filename}:${entry.lineNum}: expected "key: value", got "${entry.text}"`);
      }
      const key = entry.text.slice(0, sep).trim();
      const rest = entry.text.slice(sep + 1).trim();
      cursor += 1;

      if (rest.length > 0) {
        obj[key] = parseScalar(rest, filename, entry.lineNum);
      } else if (cursor < lines.length && lines[cursor].indent > mapIndent) {
        obj[key] = parseBlock(lines[cursor].indent);
      } else {
        obj[key] = {};
      }
    }
    return obj;
  }

  if (lines.length === 0) return {};
  const result = parseBlock(lines[0].indent);
  if (cursor < lines.length) {
    const leftover = lines[cursor];
    throw new Error(`YAML syntax error in ${filename}:${leftover.lineNum}: unexpected indentation`);
  }
  return result;
}

export function viteYamlPlugin() {
  return {
    name: 'battler-yaml',
    transform(code, id) {
      if (!/\.ya?ml$/i.test(id)) return null;
      const parsed = parseYaml(code, id);
      return {
        code: `export default ${JSON.stringify(parsed)};\n`,
        map: null,
      };
    },
  };
}

export function esbuildYamlPlugin() {
  return {
    name: 'battler-esbuild-yaml',
    setup(build) {
      build.onLoad({ filter: /\.ya?ml$/i }, async (args) => {
        const source = await fs.readFile(args.path, 'utf8');
        const parsed = parseYaml(source, args.path);
        return {
          contents: `export default ${JSON.stringify(parsed)};`,
          loader: 'js',
        };
      });
    },
  };
}
