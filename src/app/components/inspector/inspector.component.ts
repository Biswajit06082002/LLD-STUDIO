import { Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { DiagramStore } from '../../services/diagram-store.service';
import { UiService } from '../../services/ui.service';
import {
  ClassKind,
  ClassNode,
  KIND_COLORS,
  KIND_LABELS,
  Member,
  RELATION_TYPES,
  Relation,
  RelationType,
  Visibility,
} from '../../models/diagram.model';
import { formatMemberEdit, parseMember } from '../../utils/uml';

type Section = 'attributes' | 'methods';

const VIS_CYCLE: Visibility[] = ['+', '-', '#', '~'];
const VIS_NAMES: Record<Visibility, string> = { '+': 'public', '-': 'private', '#': 'protected', '~': 'package' };

@Component({
  selector: 'app-inspector',
  templateUrl: './inspector.component.html',
  styleUrl: './inspector.component.scss',
  host: {
    '[class.sheet-closed]': "ui.sheet() === 'closed'",
    '[class.sheet-peek]': "ui.sheet() === 'peek'",
    '[class.sheet-full]': "ui.sheet() === 'full'",
  },
})
export class InspectorComponent {
  protected readonly store = inject(DiagramStore);
  protected readonly ui = inject(UiService);
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  protected readonly node = this.store.selectedNode;
  protected readonly relation = this.store.selectedRelation;
  protected readonly diagram = this.store.diagram;

  protected readonly KIND_LABELS = KIND_LABELS;
  protected readonly kinds: ClassKind[] = ['class', 'abstract', 'interface', 'enum'];
  protected readonly RELATION_TYPES = RELATION_TYPES;
  protected readonly VIS_NAMES = VIS_NAMES;
  protected readonly multOptions = ['1', '0..1', '*', '1..*', '0..*', 'n'];
  protected readonly attrPlaceholder = '- id: String\n- static count: int';
  protected readonly methodPlaceholder = '+ park(v: Vehicle): Ticket\n+ abstract area(): double';
  protected readonly swatches = ['', '#e0f2fe', '#dcfce7', '#fef9c3', '#fee2e2', '#ede9fe', '#f1f5f9'];

  /** Bulk text-edit mode per section. */
  protected readonly bulk = signal<{ attributes: boolean; methods: boolean; values: boolean }>({
    attributes: false,
    methods: false,
    values: false,
  });

  protected readonly stats = computed(() => {
    const d = this.diagram();
    return {
      classes: d.nodes.length,
      relations: d.relations.length,
      members: d.nodes.reduce((s, n) => s + n.attributes.length + n.methods.length, 0),
    };
  });

  constructor() {
    effect(() => {
      const tick = this.store.focusNameTick();
      if (!tick) return;
      untracked(() => {
        setTimeout(() => {
          const el = this.nameInput()?.nativeElement;
          el?.focus();
          el?.select();
        }, 30);
      });
    });
  }

  // ---------- class ----------

  protected kindColor(k: ClassKind) {
    return KIND_COLORS[k];
  }

  protected rename(n: ClassNode, value: string) {
    this.store.patchNode(n.id, { name: value.replace(/\s+/g, '') }, { coalesce: 'name:' + n.id });
  }

  protected setKind(n: ClassNode, kind: ClassKind) {
    if (n.kind === kind) return;
    const patch: Partial<ClassNode> = { kind };
    if (kind === 'enum' && !n.values.length) patch.values = ['VALUE_A', 'VALUE_B'];
    if (kind !== 'abstract' && kind !== 'interface') {
      patch.methods = n.methods.map((m) => (m.isAbstract ? { ...m, isAbstract: false } : m));
    }
    this.store.patchNode(n.id, patch);
  }

  protected setColor(n: ClassNode, color: string) {
    this.store.patchNode(n.id, { color: color || undefined });
  }

  // ---------- members ----------

  protected editText(m: Member, section: Section): string {
    return formatMemberEdit(m, section === 'methods').slice(2); // drop visibility, shown as a button
  }

  protected visName(v: Visibility) {
    return VIS_NAMES[v];
  }

  private replaceMember(n: ClassNode, section: Section, id: string, fn: (m: Member) => Member | null, coalesce?: string) {
    const list = n[section]
      .map((m) => (m.id === id ? fn(m) : m))
      .filter((m): m is Member => m !== null);
    this.store.setMembers(n.id, section, list, coalesce);
  }

  protected commitMember(n: ClassNode, section: Section, m: Member, text: string) {
    if (!text.trim()) {
      this.replaceMember(n, section, m.id, () => null);
      return;
    }
    const p = parseMember(text, m.visibility);
    if (!p) return;
    const { isMethod: _ignored, ...parsed } = p;
    const next: Member = { ...parsed, id: m.id };
    if (section === 'methods' && next.params === undefined) next.params = m.params ?? '';
    if (section === 'attributes') delete next.params;
    this.replaceMember(n, section, m.id, () => next);
  }

  protected cycleVis(n: ClassNode, section: Section, m: Member) {
    const next = VIS_CYCLE[(VIS_CYCLE.indexOf(m.visibility) + 1) % VIS_CYCLE.length];
    this.replaceMember(n, section, m.id, (x) => ({ ...x, visibility: next }));
  }

  protected toggle(n: ClassNode, section: Section, m: Member, flag: 'isStatic' | 'isAbstract') {
    this.replaceMember(n, section, m.id, (x) => ({ ...x, [flag]: !x[flag] }));
  }

  protected removeMember(n: ClassNode, section: Section, m: Member) {
    this.replaceMember(n, section, m.id, () => null);
  }

  protected moveMember(n: ClassNode, section: Section, index: number, delta: number) {
    const list = n[section].slice();
    const j = index + delta;
    if (j < 0 || j >= list.length) return;
    [list[index], list[j]] = [list[j], list[index]];
    this.store.setMembers(n.id, section, list);
  }

  /** Add from the quick-add input. Anything with "(" goes to methods. */
  protected addMember(n: ClassNode, section: Section, input: HTMLInputElement) {
    const text = input.value.trim();
    if (!text) return;
    const p = parseMember(text, section === 'methods' ? '+' : '-');
    if (!p) return;
    const { isMethod, ...m } = p;
    // In the methods box everything is a method; in the attributes box "(...)" routes to methods.
    const target: Section = isMethod || section === 'methods' ? 'methods' : 'attributes';
    if (target === 'methods' && m.params === undefined) m.params = '';
    if (target === 'attributes') delete m.params;
    // n may be stale if two adds happen quickly; read fresh
    const fresh = this.store.diagram().nodes.find((x) => x.id === n.id)!;
    this.store.setMembers(n.id, target, [...fresh[target], m]);
    input.value = '';
  }

  protected bulkText(n: ClassNode, section: Section | 'values'): string {
    if (section === 'values') return n.values.join('\n');
    return n[section].map((m) => formatMemberEdit(m, section === 'methods')).join('\n');
  }

  protected commitBulk(n: ClassNode, section: Section | 'values', text: string) {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (section === 'values') {
      this.store.patchNode(n.id, {
        values: lines.flatMap((l) => l.split(',')).map((v) => v.trim()).filter(Boolean),
      });
      return;
    }
    const old = n[section];
    const list: Member[] = lines.map((l, i) => {
      const { isMethod: _i, ...m } = parseMember(l, section === 'methods' ? '+' : '-')!;
      if (section === 'methods' && m.params === undefined) m.params = '';
      if (section === 'attributes') delete m.params;
      return { ...m, id: old[i]?.id ?? m.id };
    });
    this.store.setMembers(n.id, section, list);
  }

  protected toggleBulk(section: 'attributes' | 'methods' | 'values') {
    this.bulk.update((b) => ({ ...b, [section]: !b[section] }));
  }

  // ---------- relations ----------

  protected setRelType(r: Relation, type: RelationType) {
    this.store.patchRelation(r.id, { type });
    this.store.connectorType.set(type);
  }

  protected relHint(r: Relation): string {
    const s = this.store.nodeName(r.sourceId);
    const t = this.store.nodeName(r.targetId);
    switch (r.type) {
      case 'inheritance':
        return `${s} extends ${t}`;
      case 'implementation':
        return `${s} implements ${t}`;
      case 'aggregation':
        return `${s} has ${t} (${t} can exist independently)`;
      case 'composition':
        return `${s} owns ${t} (${t} is destroyed with ${s})`;
      case 'dependency':
        return `${s} depends on / uses ${t}`;
      default:
        return `${s} is associated with ${t}`;
    }
  }

  protected setRelField(r: Relation, field: 'sourceMult' | 'targetMult' | 'label', value: string) {
    this.store.patchRelation(r.id, { [field]: value }, { coalesce: field + r.id });
  }

  protected selectNode(id: string) {
    this.store.selection.set({ kind: 'node', id });
  }

  protected closePanel() {
    this.ui.closeSheet();
    this.store.selection.set(null);
  }

  protected relationsOf(n: ClassNode) {
    return this.diagram().relations.filter((r) => r.sourceId === n.id || r.targetId === n.id);
  }

  protected relTypeLabel(t: RelationType) {
    return RELATION_TYPES.find((x) => x.type === t)?.label ?? t;
  }
}
