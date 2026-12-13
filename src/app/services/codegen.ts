import { ClassNode, Diagram, Member, Relation } from '../models/diagram.model';
import { toCamel } from '../utils/uml';

export type CodeLang = 'java' | 'typescript' | 'python';

export interface GeneratedFile {
  name: string;
  nodeId: string;
  code: string;
}

interface ClassInfo {
  node: ClassNode;
  parents: ClassNode[];
  interfaces: ClassNode[];
  /** Has-a fields derived from association / aggregation / composition. */
  relFields: { name: string; type: string; many: boolean; kind: Relation['type'] }[];
  deps: string[];
}

function isMany(mult: string): boolean {
  return /\*|n|\.\.\s*[2-9]/i.test(mult);
}

function analyze(d: Diagram): ClassInfo[] {
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  return d.nodes.map((node) => {
    const info: ClassInfo = { node, parents: [], interfaces: [], relFields: [], deps: [] };
    const existing = new Set(node.attributes.map((a) => a.name.toLowerCase()));
    for (const r of d.relations) {
      if (r.sourceId !== node.id) continue;
      const t = byId.get(r.targetId);
      if (!t) continue;
      if (r.type === 'inheritance' || r.type === 'implementation') {
        if (t.kind === 'interface' && node.kind !== 'interface') info.interfaces.push(t);
        else info.parents.push(t);
      } else if (r.type === 'dependency') {
        info.deps.push(t.name);
      } else {
        const many = isMany(r.targetMult);
        let name = r.label && /^[A-Za-z_]\w*$/.test(r.label) ? r.label : toCamel(t.name) + (many ? 's' : '');
        if (existing.has(name.toLowerCase())) continue;
        // skip if an attribute already references this type
        if (node.attributes.some((a) => a.type.includes(t.name))) continue;
        existing.add(name.toLowerCase());
        info.relFields.push({ name, type: t.name, many, kind: r.type });
      }
    }
    return info;
  });
}

const JAVA_VIS: Record<string, string> = { '+': 'public', '-': 'private', '#': 'protected', '~': '' };
const TS_VIS: Record<string, string> = { '+': 'public', '-': 'private', '#': 'protected', '~': '' };

function splitParams(params: string | undefined): { name: string; type: string }[] {
  if (!params?.trim()) return [];
  return params.split(',').map((p) => {
    const [n, t] = p.split(':').map((s) => s.trim());
    return { name: n || 'arg', type: t || '' };
  });
}

function javaType(t: string): string {
  if (!t) return 'Object';
  return t
    .replace(/\bstring\b/g, 'String')
    .replace(/\bbool\b/g, 'boolean')
    .replace(/\bnumber\b/g, 'double')
    .replace(/^(\w+)\[\]$/, 'List<$1>');
}

function tsType(t: string): string {
  if (!t) return 'unknown';
  return t
    .replace(/\b(String|char)\b/g, 'string')
    .replace(/\b(int|long|double|float|short|Integer|Long|Double|Float)\b/g, 'number')
    .replace(/\b(boolean|Boolean)\b/g, 'boolean')
    .replace(/\bList<(.+)>/, '$1[]')
    .replace(/\bMap<(.+),\s*(.+)>/, 'Map<$1, $2>');
}

function pyType(t: string): string {
  if (!t) return 'object';
  return t
    .replace(/\b(String|string|char)\b/g, 'str')
    .replace(/\b(int|long|short|Integer|Long)\b/g, 'int')
    .replace(/\b(double|float|Double|Float|number)\b/g, 'float')
    .replace(/\b(boolean|Boolean)\b/g, 'bool')
    .replace(/\bvoid\b/g, 'None')
    .replace(/\bList<(.+)>/, 'list[$1]')
    .replace(/\bMap<(.+),\s*(.+)>/, 'dict[$1, $2]')
    .replace(/^(\w+)\[\]$/, 'list[$1]');
}

function javaDefaultReturn(type: string): string | null {
  const t = type.trim();
  if (!t || t === 'void') return null;
  if (/^(int|long|short|byte|double|float|char)$/.test(t)) return 'return 0;';
  if (t === 'boolean') return 'return false;';
  return 'return null;';
}

// ---------------- Java ----------------
function genJava(c: ClassInfo): string {
  const n = c.node;
  const lines: string[] = [];
  const usesList = c.relFields.some((f) => f.many) || n.attributes.some((a) => /List</.test(a.type));
  const usesMap = n.attributes.some((a) => /Map</.test(a.type)) || n.methods.some((m) => /Map</.test(m.type));
  if (usesList) lines.push('import java.util.ArrayList;', 'import java.util.List;');
  if (usesMap) lines.push('import java.util.HashMap;', 'import java.util.Map;');
  if (lines.length) lines.push('');

  if (n.kind === 'enum') {
    lines.push(`public enum ${n.name} {`);
    lines.push('    ' + (n.values.join(',\n    ') || 'VALUE') + (n.methods.length ? ';' : ''));
    for (const m of n.methods) lines.push('', ...javaMethod(m, n, false));
    lines.push('}');
    return lines.join('\n');
  }

  let header = `public ${n.kind === 'abstract' ? 'abstract class' : n.kind === 'interface' ? 'interface' : 'class'} ${n.name}`;
  if (c.parents.length) header += ` extends ${c.parents.map((p) => p.name).join(', ')}`;
  if (c.interfaces.length) header += ` implements ${c.interfaces.map((p) => p.name).join(', ')}`;
  lines.push(header + ' {');

  const body: string[] = [];
  for (const a of n.attributes) {
    const vis = n.kind === 'interface' ? '' : JAVA_VIS[a.visibility];
    const mods = [vis, a.isStatic || n.kind === 'interface' ? 'static' : '', n.kind === 'interface' ? 'final' : '']
      .filter(Boolean)
      .join(' ');
    body.push(`    ${mods ? mods + ' ' : ''}${javaType(a.type)} ${a.name};`);
  }
  for (const f of c.relFields) {
    const t = f.many ? `List<${f.type}>` : f.type;
    const init = f.many ? ' = new ArrayList<>()' : '';
    body.push(`    private ${t} ${f.name}${init}; // ${f.kind}`);
  }
  if (c.deps.length) body.push(`    // depends on: ${c.deps.join(', ')}`);

  if (n.kind !== 'interface') {
    const hasCtor = n.methods.some((m) => m.name === n.name);
    if (!hasCtor) {
      if (body.length) body.push('');
      body.push(`    public ${n.name}() {`, '    }');
    }
  }
  // inherited abstract / interface methods not declared
  const declared = new Set(n.methods.map((m) => m.name));
  const inherited: Member[] = [];
  if (n.kind === 'class') {
    for (const p of [...c.interfaces, ...c.parents]) {
      for (const m of p.methods) {
        if ((p.kind === 'interface' || m.isAbstract) && !declared.has(m.name)) {
          inherited.push(m);
          declared.add(m.name);
        }
      }
    }
  }
  for (const m of n.methods) {
    body.push('', ...javaMethod(m, n, false));
  }
  for (const m of inherited) {
    body.push('', '    @Override', ...javaMethod({ ...m, isAbstract: false }, n, true));
  }
  lines.push(...body, '}');
  return lines.join('\n');
}

function javaMethod(m: Member, n: ClassNode, override: boolean): string[] {
  const params = splitParams(m.params)
    .map((p) => `${javaType(p.type)} ${p.name}`)
    .join(', ');
  if (m.name === n.name) {
    return [`    ${JAVA_VIS[m.visibility] || 'public'} ${n.name}(${params}) {`, '        // TODO', '    }'];
  }
  const ret = m.type ? javaType(m.type) : 'void';
  if (n.kind === 'interface') {
    return [`    ${m.isStatic ? 'static ' : ''}${ret} ${m.name}(${params});`];
  }
  const vis = JAVA_VIS[m.visibility];
  const mods = [vis, m.isStatic ? 'static' : '', m.isAbstract ? 'abstract' : ''].filter(Boolean).join(' ');
  const sig = `    ${mods ? mods + ' ' : ''}${ret} ${m.name}(${params})`;
  if (m.isAbstract) return [sig + ';'];
  const r = javaDefaultReturn(ret);
  return [sig + ' {', '        // TODO: implement', ...(r ? ['        ' + r] : []), '    }'];
}

// ---------------- TypeScript ----------------
function genTs(c: ClassInfo): string {
  const n = c.node;
  const lines: string[] = [];
  const imports = new Set<string>([
    ...c.parents.map((p) => p.name),
    ...c.interfaces.map((p) => p.name),
    ...c.relFields.map((f) => f.type),
    ...c.deps,
  ]);
  imports.delete(n.name);
  for (const i of imports) lines.push(`import { ${i} } from './${i}';`);
  if (lines.length) lines.push('');

  if (n.kind === 'enum') {
    lines.push(`export enum ${n.name} {`, ...n.values.map((v) => `  ${v} = '${v}',`), '}');
    return lines.join('\n');
  }

  if (n.kind === 'interface') {
    const ext = c.parents.length ? ` extends ${c.parents.map((p) => p.name).join(', ')}` : '';
    lines.push(`export interface ${n.name}${ext} {`);
    for (const a of n.attributes) lines.push(`  ${a.name}: ${tsType(a.type)};`);
    for (const m of n.methods) lines.push(`  ${m.name}(${tsParams(m)}): ${tsType(m.type || 'void')};`);
    lines.push('}');
    return lines.join('\n');
  }

  let header = `export ${n.kind === 'abstract' ? 'abstract ' : ''}class ${n.name}`;
  if (c.parents.length) header += ` extends ${c.parents[0].name}`;
  if (c.interfaces.length) header += ` implements ${c.interfaces.map((p) => p.name).join(', ')}`;
  lines.push(header + ' {');
  for (const a of n.attributes) {
    const vis = TS_VIS[a.visibility];
    lines.push(`  ${vis ? vis + ' ' : ''}${a.isStatic ? 'static ' : ''}${a.name}!: ${tsType(a.type)};`);
  }
  for (const f of c.relFields) {
    lines.push(`  private ${f.name}: ${f.type}${f.many ? '[] = []' : ' | null = null'}; // ${f.kind}`);
  }
  const declared = new Set(n.methods.map((m) => m.name));
  const inherited: Member[] = [];
  if (n.kind === 'class') {
    for (const p of [...c.interfaces, ...c.parents])
      for (const m of p.methods)
        if ((p.kind === 'interface' || m.isAbstract) && !declared.has(m.name)) {
          inherited.push({ ...m, isAbstract: false });
          declared.add(m.name);
        }
  }
  for (const m of [...n.methods, ...inherited]) {
    const vis = TS_VIS[m.visibility];
    const ret = tsType(m.type || 'void');
    if (m.name === n.name || m.name === 'constructor') {
      lines.push('', `  constructor(${tsParams(m)}) {`, ...(c.parents.length ? ['    super();'] : []), '  }');
      continue;
    }
    const sig = `  ${vis ? vis + ' ' : ''}${m.isStatic ? 'static ' : ''}${m.isAbstract ? 'abstract ' : ''}${m.name}(${tsParams(m)}): ${ret}`;
    if (m.isAbstract) lines.push('', sig + ';');
    else lines.push('', sig + ' {', `    throw new Error('Not implemented');`, '  }');
  }
  lines.push('}');
  return lines.join('\n');
}

function tsParams(m: Member): string {
  return splitParams(m.params)
    .map((p) => `${p.name}: ${tsType(p.type)}`)
    .join(', ');
}

// ---------------- Python ----------------
function genPy(c: ClassInfo): string {
  const n = c.node;
  const lines: string[] = [];
  const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

  if (n.kind === 'enum') {
    lines.push('from enum import Enum', '', '', `class ${n.name}(Enum):`);
    n.values.forEach((v) => lines.push(`    ${v} = "${v}"`));
    if (!n.values.length) lines.push('    pass');
    return lines.join('\n');
  }
  const abstract = n.kind === 'abstract' || n.kind === 'interface';
  if (abstract) lines.push('from abc import ABC, abstractmethod', '', '');
  const bases = [...c.parents, ...c.interfaces].map((p) => p.name);
  if (abstract && !bases.length) bases.push('ABC');
  lines.push(`class ${n.name}${bases.length ? '(' + bases.join(', ') + ')' : ''}:`);

  const body: string[] = [];
  const statics = n.attributes.filter((a) => a.isStatic);
  for (const a of statics) body.push(`    ${a.name}: ${pyType(a.type)} = None`);
  const inst = n.attributes.filter((a) => !a.isStatic);
  if (n.kind !== 'interface' && (inst.length || c.relFields.length || c.parents.length)) {
    if (body.length) body.push('');
    body.push('    def __init__(self):');
    if (c.parents.length) body.push('        super().__init__()');
    for (const a of inst) {
      const prefix = a.visibility === '-' ? '__' : a.visibility === '#' ? '_' : '';
      body.push(`        self.${prefix}${snake(a.name)}: ${pyType(a.type)} = None`);
    }
    for (const f of c.relFields) {
      body.push(`        self._${snake(f.name)}: ${f.many ? `list["${f.type}"] = []` : `"${f.type}" = None`}  # ${f.kind}`);
    }
  }
  for (const m of n.methods) {
    const isAbs = m.isAbstract || n.kind === 'interface';
    const params = splitParams(m.params).map((p) => `${snake(p.name)}: ${pyType(p.type)}`);
    const name = m.visibility === '-' ? '_' + snake(m.name) : snake(m.name);
    body.push('');
    if (m.isStatic) body.push('    @staticmethod');
    if (isAbs) body.push('    @abstractmethod');
    const self = m.isStatic ? [] : ['self'];
    body.push(`    def ${name}(${[...self, ...params].join(', ')}) -> ${pyType(m.type || 'None')}:`);
    body.push(isAbs ? '        ...' : '        raise NotImplementedError');
  }
  if (!body.length) body.push('    pass');
  lines.push(...body);
  return lines.join('\n');
}

export function generateCode(d: Diagram, lang: CodeLang): GeneratedFile[] {
  const ext = { java: '.java', typescript: '.ts', python: '.py' }[lang];
  return analyze(d).map((c) => {
    const fileName = lang === 'python' ? c.node.name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase() : c.node.name;
    const code = lang === 'java' ? genJava(c) : lang === 'typescript' ? genTs(c) : genPy(c);
    return { name: (fileName || 'Unnamed') + ext, nodeId: c.node.id, code };
  });
}
