# LLD Studio

An interactive UML class-diagram playground for practicing Low Level Design (Angular 21).

## Features
- Classes, abstract classes, interfaces and enums; attributes / methods with visibility, `static`, `abstract`
- Fast member entry with UML syntax: `- name: String`, `+ static getInstance(): Lot`, `# abstract area(): double`
  (or "Edit as text" to paste many lines at once)
- Relationships: association, inheritance, implementation, dependency, aggregation, composition
  with multiplicities (`1`, `0..1`, `*`, `1..*`) and labels. Drag a class's handle onto another class;
  drop on empty space to create and connect a new class.
- Pan (drag background / right-drag), zoom (scroll), fit to screen, snap to grid, undo / redo
- Multiple designs saved in the browser (localStorage), requirements/notes per design
- Export PNG / SVG, save & import `.json`
- Code tab: generates Java / Python / TypeScript skeletons from the diagram
- Interview timer (stopwatch or 15–60 min countdown)

## On a phone
- **Pinch** to zoom, drag with one finger to pan, **double-tap** empty space to add a class
- Tap a class to edit it in the bottom sheet (drag the grab bar / tap it to expand)
- **Connect →** in the sheet, then tap another class, creates a relationship of the current connector style
- ⋮ menu: switch to generated code, requirements & notes, export / import
- Installable: open the hosted site and use *Add to Home Screen*. It works offline (service worker), so
  you can practice without a connection; designs are stored on the device.

## Run locally
```bash
npm install
npm start          # http://localhost:4200
```

## Build & host
```bash
npm run build      # output in dist/lld-studio/browser
```
The output is a static site — deploy `dist/lld-studio/browser` to Netlify, Vercel, GitHub Pages
(`ng build --base-href /<repo>/`), Firebase Hosting, or any static file server.

## Shortcuts
| Key | Action |
| --- | --- |
| Double-click canvas | New class |
| N / I / A / E | New class / interface / abstract / enum |
| 1 – 6 | Connector style (also changes the selected relation) |
| Del / Backspace | Delete selection |
| Ctrl+D | Duplicate class |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Arrow keys (+Shift) | Nudge selected class |
| Enter | Rename selected class |
| F | Fit to screen |
