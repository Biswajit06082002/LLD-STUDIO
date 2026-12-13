import { Component, computed, inject, signal } from '@angular/core';
import { DiagramStore } from '../../services/diagram-store.service';
import { ExportService } from '../../services/export.service';
import { CodeLang, generateCode } from '../../services/codegen';

const KEYWORDS: Record<CodeLang, string[]> = {
  java: ['public', 'private', 'protected', 'class', 'interface', 'enum', 'extends', 'implements', 'static', 'final',
    'abstract', 'void', 'return', 'new', 'import', 'null', 'int', 'long', 'double', 'float', 'boolean', 'char', 'false', 'true'],
  typescript: ['export', 'import', 'from', 'class', 'interface', 'enum', 'extends', 'implements', 'public', 'private',
    'protected', 'static', 'abstract', 'constructor', 'super', 'throw', 'new', 'null', 'string', 'number', 'boolean',
    'void', 'unknown', 'readonly'],
  python: ['from', 'import', 'class', 'def', 'self', 'return', 'raise', 'pass', 'None', 'True', 'False', 'super'],
};

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlight(code: string, lang: CodeLang): string {
  const kw = new RegExp(`\\b(${KEYWORDS[lang].join('|')})\\b`, 'g');
  return code
    .split('\n')
    .map((line) => {
      const commentIdx = lang === 'python' ? line.indexOf('#') : line.indexOf('//');
      let code = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
      const comment = commentIdx >= 0 ? line.slice(commentIdx) : '';
      code = escapeHtml(code)
        .replace(/('[^']*'|"[^"]*")/g, '<span class="s">$1</span>')
        .replace(/(@\w+)/g, '<span class="a">$1</span>')
        .replace(kw, '<span class="k">$1</span>')
        .replace(/\b([A-Z]\w*)\b(?![^<]*>)/g, '<span class="t">$1</span>');
      return code + (comment ? `<span class="c">${escapeHtml(comment)}</span>` : '');
    })
    .join('\n');
}

@Component({
  selector: 'app-code-view',
  template: `
    <aside class="explorer">
      <div class="ex-title">Generated files</div>
      <div class="langs">
        @for (l of langs; track l.id) {
          <button [class.active]="lang() === l.id" (click)="lang.set(l.id)">{{ l.label }}</button>
        }
      </div>
      <button class="file" [class.active]="selected() === null" (click)="selected.set(null)">
        <span class="fi">∗</span> All files
      </button>
      @for (f of files(); track f.nodeId) {
        <button class="file" [class.active]="selected() === f.nodeId" (click)="selected.set(f.nodeId)">
          <span class="fi">{{ ext() }}</span> {{ f.name }}
        </button>
      }
      @if (!files().length) {
        <div class="none">Add classes on the diagram to generate code.</div>
      }
    </aside>
    <section class="editor">
      <div class="ed-bar">
        <span>{{ currentName() }}</span>
        <div class="ed-actions">
          <button (click)="copy()">{{ copied() ? 'Copied ✓' : 'Copy' }}</button>
          <button (click)="download()">Download</button>
        </div>
      </div>
      <pre><code [innerHTML]="html()"></code></pre>
      <div class="note">
        Skeleton code generated from your diagram: inheritance → extends, implementation → implements,
        association/aggregation/composition → fields (use <b>*</b> multiplicity for collections). Use it to sanity-check your design.
      </div>
    </section>
  `,
  styles: `
    :host { display: flex; flex: 1; min-height: 0; background: #0f172a; color: #e2e8f0; }
    .explorer { width: 240px; border-right: 1px solid #1e293b; padding: 12px 8px; overflow-y: auto; background: #0b1120; }
    .ex-title { font-size: 10.5px; text-transform: uppercase; letter-spacing: .08em; font-weight: 700; color: #64748b; padding: 0 8px 10px; }
    .langs { display: flex; gap: 4px; padding: 0 6px 12px; }
    .langs button { flex: 1; border: 1px solid #334155; background: none; color: #94a3b8; border-radius: 6px; padding: 5px 0; font: inherit; font-size: 11.5px; cursor: pointer; }
    .langs button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }
    .file { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; background: none; border: none; color: #cbd5e1; font: inherit; font-size: 12.5px; padding: 6px 10px; border-radius: 6px; cursor: pointer; }
    .file:hover { background: #1e293b; }
    .file.active { background: #1e1b4b; color: #c7d2fe; }
    .fi { font-size: 9.5px; font-weight: 700; color: #818cf8; width: 26px; }
    .none { font-size: 12px; color: #64748b; padding: 10px; }
    .editor { flex: 1; display: flex; flex-direction: column; min-width: 0; }
    .ed-bar { display: flex; justify-content: space-between; align-items: center; padding: 8px 16px; border-bottom: 1px solid #1e293b; font-size: 12.5px; color: #94a3b8; }
    .ed-actions { display: flex; gap: 6px; }
    .ed-actions button { border: 1px solid #334155; background: #111827; color: #e2e8f0; border-radius: 6px; padding: 5px 12px; font: inherit; font-size: 12px; cursor: pointer; }
    .ed-actions button:hover { border-color: #6366f1; }
    pre { flex: 1; margin: 0; padding: 16px 20px; overflow: auto; font-family: 'JetBrains Mono', 'Cascadia Code', Consolas, monospace; font-size: 13px; line-height: 1.6; tab-size: 4; }
    .note { padding: 10px 16px; font-size: 11.5px; color: #64748b; border-top: 1px solid #1e293b; }
    @media (max-width: 768px) {
      :host { flex-direction: column; }
      .explorer {
        width: 100%; display: flex; align-items: center; gap: 6px; padding: 8px;
        overflow-x: auto; overflow-y: hidden; border-right: none; border-bottom: 1px solid #1e293b; flex-shrink: 0;
      }
      .ex-title, .none { display: none; }
      .langs { padding: 0; flex-shrink: 0; }
      .langs button { padding: 7px 10px; }
      .file { width: auto; white-space: nowrap; flex-shrink: 0; border: 1px solid #1e293b; padding: 7px 10px; }
      .fi { width: auto; }
      pre { font-size: 12px; padding: 12px; }
      .ed-bar { padding: 8px 10px; }
      .note { display: none; }
    }
    :host ::ng-deep .k { color: #c084fc; }
    :host ::ng-deep .t { color: #67e8f9; }
    :host ::ng-deep .s { color: #86efac; }
    :host ::ng-deep .c { color: #64748b; font-style: italic; }
    :host ::ng-deep .a { color: #fbbf24; }
  `,
})
export class CodeViewComponent {
  private readonly store = inject(DiagramStore);
  private readonly exporter = inject(ExportService);

  protected readonly langs: { id: CodeLang; label: string }[] = [
    { id: 'java', label: 'Java' },
    { id: 'python', label: 'Python' },
    { id: 'typescript', label: 'TS' },
  ];
  protected readonly lang = signal<CodeLang>((localStorage.getItem('lld-studio:lang') as CodeLang) || 'java');
  protected readonly selected = signal<string | null>(null);
  protected readonly copied = signal(false);

  protected readonly files = computed(() => {
    localStorage.setItem('lld-studio:lang', this.lang());
    return generateCode(this.store.diagram(), this.lang());
  });
  protected readonly ext = computed(() => ({ java: 'JAVA', typescript: 'TS', python: 'PY' })[this.lang()]);
  private readonly currentFile = computed(() => this.files().find((f) => f.nodeId === this.selected()) ?? null);
  protected readonly currentName = computed(() => this.currentFile()?.name ?? `All files (${this.files().length})`);
  private readonly text = computed(() => {
    const f = this.currentFile();
    if (f) return f.code;
    const sep = this.lang() === 'python' ? '#' : '//';
    return this.files()
      .map((x) => `${sep} ===== ${x.name} =====\n${x.code}`)
      .join('\n\n');
  });
  protected readonly html = computed(() => highlight(this.text(), this.lang()));

  protected async copy() {
    await navigator.clipboard.writeText(this.text());
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }

  protected download() {
    const f = this.currentFile();
    const ext = { java: '.java', typescript: '.ts', python: '.py' }[this.lang()];
    const name = f ? f.name : (this.store.diagram().name || 'design').replace(/\W+/g, '_') + '_all' + ext;
    this.exporter.download(name, new Blob([this.text()], { type: 'text/plain' }));
  }
}
