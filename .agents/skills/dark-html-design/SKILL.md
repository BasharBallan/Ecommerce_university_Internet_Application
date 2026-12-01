---
name: dark-html-design
description: >-
  Use this skill when the user asks to create an HTML guide, evaluation document,
  report, or any structured reference page. It provides the exact CSS design system,
  component patterns, and JavaScript utilities to produce a stunning dark-themed
  interactive HTML file with accordions, code blocks with syntax highlighting,
  copy buttons, animated grid background, and an interview-ready answer format.
  Activate on requests like: "اعمل html", "اعمل pdf", "اعمل دليل", "اعمل تقرير".
---

# Dark HTML Design System

This skill teaches you to produce professional, dark-themed interactive HTML documents.
Always follow this system exactly — do NOT use Bootstrap, Tailwind, or any CDN library.
Everything must be pure HTML + CSS + vanilla JS.

## Core Design Principles

1. **Dark background always** — never white/light as default
2. **Accordion cards** — questions/sections collapse by default, open on click
3. **Sticky navbar** — tab switching between sections (e.g., Code Questions / Theory)
4. **Animated grid** — subtle grid lines via `background-image: linear-gradient(...)`
5. **Glow effects** — colored borders + box-shadow on hover
6. **Real code from project** — NEVER write fake placeholder code
7. **Interview answer box** — every Q&A ends with a green box containing a sample answer

---

## CSS Variables — Copy Exactly

```css
:root {
  --blue: #2563eb;
  --blue-dark: #1d4ed8;
  --blue-glow: rgba(37,99,235,0.15);
  --teal: #0891b2;
  --green: #059669;
  --amber: #d97706;
  --red: #dc2626;
  --purple: #7c3aed;
  --bg: #0a0f1e;
  --bg-card: #0d1526;
  --bg-card2: #111827;
  --border: rgba(255,255,255,0.07);
  --border-bright: rgba(255,255,255,0.14);
  --text: #f1f5f9;
  --text-muted: #94a3b8;
  --text-dim: #64748b;
  --code-bg: #060c18;
  --radius: 16px;
}
```

---

## Animated Grid Background

```css
body::before {
  content: '';
  position: fixed;
  inset: 0;
  background-image:
    linear-gradient(rgba(37,99,235,0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(37,99,235,0.04) 1px, transparent 1px);
  background-size: 50px 50px;
  pointer-events: none;
  z-index: 0;
}
```

---

## Hero Section Pattern

```html
<header class="hero">
  <div class="hero-eyebrow">📌 Context Label Here</div>
  <h1>Main Title<br>Subtitle</h1>
  <p class="hero-sub">Brief description of this document's purpose.</p>
  <div class="hero-badges">
    <span class="hero-badge">🏷️ Tag 1</span>
    <span class="hero-badge">🏷️ Tag 2</span>
  </div>
</header>
```

```css
.hero {
  position: relative;
  padding: 70px 24px 60px;
  text-align: center;
  overflow: hidden;
  z-index: 1;
}
.hero::before {
  content: '';
  position: absolute;
  top: -120px; left: 50%;
  transform: translateX(-50%);
  width: 900px; height: 500px;
  background: radial-gradient(ellipse at center, rgba(37,99,235,0.22) 0%, transparent 70%);
  pointer-events: none;
}
.hero h1 {
  font-size: clamp(2rem, 5vw, 3.4rem);
  font-weight: 900;
  background: linear-gradient(135deg, #ffffff 0%, #93c5fd 50%, #60a5fa 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}
.hero-badge {
  background: rgba(255,255,255,0.05);
  border: 1px solid var(--border-bright);
  padding: 7px 16px;
  border-radius: 50px;
  font-size: 0.85rem;
  color: var(--text-muted);
  font-weight: 600;
}
```

---

## Sticky Toolbar with Tab Switching

```html
<nav class="toolbar">
  <div class="nav-tabs">
    <button class="nav-tab active" onclick="showTab('code', this)">💻 الأسئلة البرمجية</button>
    <button class="nav-tab" onclick="showTab('theory', this)">🧠 المفاهيم النظرية</button>
  </div>
  <div class="toolbar-right">
    <button class="btn btn-ghost" onclick="expandAll()">📖 فتح الكل</button>
    <button class="btn btn-primary" onclick="window.print()">🖨️ PDF</button>
  </div>
</nav>
```

```css
.toolbar {
  position: sticky;
  top: 0; z-index: 100;
  background: rgba(10,15,30,0.85);
  backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--border);
  padding: 12px 24px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.nav-tabs {
  display: flex; gap: 4px;
  background: rgba(255,255,255,0.04);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 4px;
}
.nav-tab {
  background: none; border: none;
  color: var(--text-dim);
  font-size: 0.88rem; font-weight: 700;
  padding: 8px 18px; border-radius: 7px;
  cursor: pointer; transition: all 0.15s;
}
.nav-tab.active { background: var(--blue); color: #fff; }
```

---

## Accordion Question Card

Each question card must have: color variant, badge number, title, tag, toggle arrow, and body.

```html
<!-- Color variants: blue / teal / green / amber / red / purple -->
<div class="qcard blue open">
  <div class="qcard-header" onclick="toggleCard(this)">
    <div class="q-badge">1</div>
    <h3>نص السؤال هنا</h3>
    <span class="qtag">Topic Tag</span>
    <div class="toggle-icon">▼</div>
  </div>
  <div class="qcard-body">
    <div class="file-path">📁 <span>path/to/file.js</span> — السطر N–M</div>
    <div class="code-wrap">
      <div class="code-topbar">
        <div class="code-dots">
          <span style="background:#ff5f56"></span>
          <span style="background:#ffbd2e"></span>
          <span style="background:#27c93f"></span>
        </div>
        <span class="filename">filename.js</span>
        <button class="copy-btn" onclick="copyCode(this)">نسخ</button>
      </div>
      <pre><code>// Real code from project here</code></pre>
    </div>
    <div class="exp-title">🔍 شرح التعليمات</div>
    <div class="steps">
      <div class="step">
        <div class="step-dot">1</div>
        <div>Explanation of line/concept...</div>
      </div>
    </div>
    <div class="analogy">
      <div class="analogy-label">🎯 تشبيه من الحياة</div>
      Real-world analogy using everyday situations...
    </div>
    <div class="interview-box">
      <div class="interview-label">🎯 إجابة المقابلة</div>
      <p>"Sample answer the student can say to the professor..."</p>
    </div>
  </div>
</div>
```

```css
.qcard {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  margin-bottom: 20px;
  overflow: hidden;
  transition: border-color 0.2s, box-shadow 0.2s;
}
.qcard:hover { border-color: var(--border-bright); }
/* Color variants */
.qcard.blue { --accent: var(--blue); --glow: var(--blue-glow); }
.qcard.teal { --accent: var(--teal); --glow: rgba(8,145,178,0.15); }
.qcard.green { --accent: var(--green); --glow: rgba(5,150,105,0.12); }
.qcard.amber { --accent: var(--amber); --glow: rgba(217,119,6,0.12); }
.qcard.red { --accent: var(--red); --glow: rgba(220,38,38,0.12); }
.qcard.purple { --accent: var(--purple); --glow: rgba(124,58,237,0.12); }

.q-badge {
  width: 36px; height: 36px; border-radius: 10px;
  background: var(--glow);
  border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
  color: var(--accent);
  font-weight: 900;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.qcard-body { display: none; padding: 0 24px 24px; border-top: 1px solid var(--border); }
.qcard.open .qcard-body { display: block; }
.toggle-icon { transition: transform 0.2s; }
.qcard.open .toggle-icon { transform: rotate(180deg); }
```

---

## Code Block with Working Copy Button

```css
.code-wrap {
  border-radius: 12px; overflow: hidden;
  border: 1px solid rgba(255,255,255,0.08);
  margin: 12px 0 20px;
}
.code-topbar {
  background: #060c18;
  padding: 10px 16px;
  display: flex; justify-content: space-between; align-items: center;
}
.code-dots span { width: 11px; height: 11px; border-radius: 50%; }
.filename { font-family: 'Fira Code', monospace; font-size: 0.78rem; color: #475569; }
pre {
  background: var(--code-bg); color: #e2e8f0;
  padding: 20px; overflow-x: auto;
  font-family: 'Fira Code', monospace; font-size: 0.84rem; line-height: 1.65;
  direction: ltr; text-align: left;
}
/* Syntax highlight classes */
.kw { color: #818cf8; }   /* keywords: const, await, if */
.str { color: #86efac; }  /* strings */
.cmt { color: #475569; font-style: italic; } /* comments */
.fn  { color: #67e8f9; }  /* function names */
.num { color: #fda4af; }  /* numbers */
.prop { color: #fcd34d; } /* property names */
```

---

## JavaScript Utilities (Always Include)

```javascript
function toggleCard(header) {
  header.closest('.qcard').classList.toggle('open');
}

function showTab(tab, btn) {
  document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('codeSection').style.display = tab === 'code' ? '' : 'none';
  document.getElementById('theorySection').style.display = tab === 'theory' ? '' : 'none';
}

function expandAll() {
  document.querySelectorAll('.qcard').forEach(c => c.classList.add('open'));
}

function copyCode(btn) {
  const pre = btn.closest('.code-wrap').querySelector('pre');
  navigator.clipboard.writeText(pre.innerText).then(() => {
    btn.textContent = '✔ تم';
    btn.style.cssText = 'background:rgba(5,150,105,0.2);color:#34d399;border-color:rgba(5,150,105,0.3)';
    setTimeout(() => { btn.textContent = 'نسخ'; btn.style.cssText = ''; }, 2000);
  });
}
```

---

## Proof/Stats Box

For showing real benchmark numbers:

```html
<div class="proof-box">
  <h4>📊 النتيجة الفعلية من سكربت الاختبار</h4>
  <div class="proof-row">
    <div class="proof-stat"><span class="val">500</span><span class="lbl">طلب أُرسل</span></div>
    <div class="proof-stat"><span class="val" style="color:#34d399">100%</span><span class="lbl">نجاح تام</span></div>
    <div class="proof-stat"><span class="val" style="color:#f87171">0</span><span class="lbl">أخطاء</span></div>
  </div>
</div>
```

---

## Checklist Before Saving

Before writing the final HTML file, verify:
- [ ] All CSS is inside `<style>` tag in `<head>` — no external files
- [ ] Font: `'Cairo'` for Arabic text, `'Fira Code'` for code — load from Google Fonts
- [ ] Every question card has: file path, real code, step explanations, interview answer
- [ ] `window.print()` works for PDF export — test `@media print` styles
- [ ] Tab switching shows/hides sections correctly
- [ ] Copy button works on all code blocks
- [ ] No placeholder text — all content is real and project-specific
