export type Visibility = '+' | '-' | '#' | '~';
export type ClassKind = 'class' | 'abstract' | 'interface' | 'enum';
export type RelationType =
  | 'association'
  | 'inheritance'
  | 'implementation'
  | 'dependency'
  | 'aggregation'
  | 'composition';

export interface Member {
  id: string;
  visibility: Visibility;
  name: string;
  /** Attribute type or method return type. */
  type: string;
  /** Only for methods: raw parameter list, e.g. "vehicle: Vehicle, spotId: int". */
  params?: string;
  isStatic?: boolean;
  isAbstract?: boolean;
}

export interface ClassNode {
  id: string;
  name: string;
  kind: ClassKind;
  x: number;
  y: number;
  attributes: Member[];
  methods: Member[];
  /** Enum constants. */
  values: string[];
  /** Optional header color override. */
  color?: string;
}

export interface Relation {
  id: string;
  type: RelationType;
  /** For inheritance/implementation: child -> parent. For aggregation/composition: whole -> part. */
  sourceId: string;
  targetId: string;
  sourceMult: string;
  targetMult: string;
  label: string;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface Diagram {
  id: string;
  name: string;
  nodes: ClassNode[];
  relations: Relation[];
  notes: string;
  viewport: Viewport;
  updatedAt: number;
  /** Set on the built-in example until the user edits it; untouched examples aren't synced. */
  example?: boolean;
}

export type Selection =
  | { kind: 'node'; id: string }
  | { kind: 'relation'; id: string }
  | null;

export const RELATION_TYPES: { type: RelationType; label: string; hint: string }[] = [
  { type: 'association', label: 'Association', hint: 'A uses / knows B' },
  { type: 'inheritance', label: 'Inheritance', hint: 'A extends B (child → parent)' },
  { type: 'implementation', label: 'Implementation', hint: 'A implements interface B' },
  { type: 'dependency', label: 'Dependency', hint: 'A depends on B (temporary use)' },
  { type: 'aggregation', label: 'Aggregation', hint: 'A has B (B can live alone)' },
  { type: 'composition', label: 'Composition', hint: 'A owns B (B dies with A)' },
];

export const KIND_LABELS: Record<ClassKind, string> = {
  class: 'Class',
  abstract: 'Abstract Class',
  interface: 'Interface',
  enum: 'Enum',
};

export const KIND_COLORS: Record<ClassKind, string> = {
  class: '#eef2ff',
  abstract: '#fff7ed',
  interface: '#ecfdf5',
  enum: '#fdf4ff',
};

export function uid(prefix = ''): string {
  return prefix + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
}

export function emptyDiagram(name: string): Diagram {
  return {
    id: uid('d_'),
    name,
    nodes: [],
    relations: [],
    notes: '',
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: Date.now(),
  };
}
