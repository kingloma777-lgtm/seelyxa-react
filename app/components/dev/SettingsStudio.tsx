/**
 * Dev-only settings studio.
 *
 * The hosted Twilight panel is owned by the engine and cannot be restyled from
 * this repo. This panel is the theme-owned mirror: it reads the SAME
 * `twilight.json` (headings, technologies, labels, descriptions, defaults) and
 * writes through the SAME `POST /__twilight/preview` the editor uses. No key is
 * renamed, no default is redefined, and nothing here is imported in a
 * production build (`__root.tsx` gates it behind `import.meta.env.DEV`).
 *
 * Layout contract: the panel is a portal on <body>, never on `.app-inner`, so
 * the store's own token layer cannot leak into it and its fixed position never
 * becomes a block-level scroll container.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { applyGlobalSettings, readGlobalSettings } from '../../lib/storeSettings';
import {
  normalizeHex,
  parseHexInput,
  toState,
  type PreviewState,
  type RawManifest,
} from '../../lib/devColorFields';
import {
  collectStudio,
  conditionTargets,
  describeConditions,
  imageValue,
  serializeStudioValue,
  withSettingValue,
  withoutSettingValue,
  type StudioField,
  type StudioSection,
  type Tech,
} from './settingsStudioFields';

const ENDPOINT = '/__twilight/preview';
/** Never equals the engine store's per-tab id, so our writes are always adopted. */
const SOURCE = 'seelyxa-settings-studio';
const SAVE_DELAY = 260;
const EDITOR_FRAME_ATTR = 'data-twilight-editor';

const LIGHT = {
  '--ss-bg': '#ffffff',
  '--ss-ink': '#0f172a',
  '--ss-muted': '#64748b',
  '--ss-line': '#e2e8f0',
  '--ss-field': '#f8fafc',
  '--ss-hover': '#f1f5f9',
  '--ss-tint': '#f4f6fa',
  '--ss-accent': '#0d9488',
  '--ss-html-bg': 'rgba(13,148,136,.10)',
  '--ss-html-ink': '#0f766e',
  '--ss-html-line': 'rgba(13,148,136,.30)',
  '--ss-css-bg': 'rgba(37,99,235,.10)',
  '--ss-css-ink': '#1d4ed8',
  '--ss-css-line': 'rgba(37,99,235,.30)',
  '--ss-js-bg': 'rgba(217,119,6,.10)',
  '--ss-js-ink': '#b45309',
  '--ss-js-line': 'rgba(217,119,6,.30)',
} as React.CSSProperties;

const DARK = {
  '--ss-bg': '#0f172a',
  '--ss-ink': '#e2e8f0',
  '--ss-muted': '#94a3b8',
  '--ss-line': '#1e293b',
  '--ss-field': '#111c30',
  '--ss-hover': '#16233b',
  '--ss-tint': '#0b1220',
  '--ss-accent': '#2dd4bf',
  '--ss-html-bg': 'rgba(45,212,191,.14)',
  '--ss-html-ink': '#5eead4',
  '--ss-html-line': 'rgba(45,212,191,.32)',
  '--ss-css-bg': 'rgba(96,165,250,.14)',
  '--ss-css-ink': '#93c5fd',
  '--ss-css-line': 'rgba(96,165,250,.32)',
  '--ss-js-bg': 'rgba(251,191,36,.14)',
  '--ss-js-ink': '#fcd34d',
  '--ss-js-line': 'rgba(251,191,36,.32)',
} as React.CSSProperties;

const CSS = `
/* Trigger. It sits on the same edge the panel slides out of — inline-start,
   the right edge in RTL — and clears the storefront's mobile bottom bar
   (52px inner + 12px padding + safe area) so it is never tapped through a
   bar icon and never hides underneath it. */
.ss-fab{position:fixed;inset-inline-start:14px;bottom:calc(88px + var(--safe-bottom,0px));z-index:2147483001;
  width:48px;height:48px;padding:0;border-radius:16px;
  border:1px solid var(--ss-line);background:var(--ss-bg);cursor:pointer;display:flex;align-items:center;justify-content:center;
  color:var(--ss-ink);box-shadow:0 10px 26px -8px rgba(15,23,42,.34),0 2px 6px rgba(15,23,42,.10);
  transition:transform .16s ease,box-shadow .16s ease,border-color .16s ease}
.ss-fab:hover{transform:translateY(-2px);border-color:var(--ss-accent);
  box-shadow:0 14px 30px -10px rgba(15,23,42,.40),0 3px 8px rgba(15,23,42,.12)}
.ss-fab:active{transform:translateY(0)}
.ss-fab:focus-visible{outline:2px solid var(--ss-accent);outline-offset:2px}
.ss-fab-mark{display:block;width:21px;height:21px}
.ss-fab-mark svg{display:block;width:21px;height:21px}

/* ---- side panel --------------------------------------------------------
   Pinned to the inline-start edge: the RIGHT edge in RTL (this theme's
   default) and the left edge in LTR, so the panel always opens from the side
   the reading order starts on. It overlays the storefront instead of shifting
   it, and its z-index sits far above the mobile bottom bar (z-220) and the
   nav drawer, so it is never clipped or covered.
   --ss-slide carries the hidden offset: +100% slides it off the right edge,
   -100% off the left. Only the variable flips with direction, so the
   modifier class below never has to fight a direction selector. */
/* The scrim is also the scroll guard: touch-action:none stops a touch drag
   from starting a page scroll, and overscroll-behavior:contain stops the
   panel's own scroll from chaining into the page. Neither touches the
   html/body overflow, which is what used to throw the merchant back to the
   top of the page the moment the panel opened. */
.ss-scrim{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.30);
  touch-action:none;overscroll-behavior:contain;
  opacity:0;transition:opacity .24s ease;pointer-events:none}
.ss-scrim--in{opacity:1;pointer-events:auto}
.ss-panel{position:fixed;inset-block:0;inset-inline-start:0;z-index:2147483001;box-sizing:border-box;
  --ss-slide:100%;
  width:min(560px,100vw);max-width:100vw;
  display:flex;flex-direction:column;overflow:hidden;
  border-inline-end:1px solid var(--ss-line);
  background:var(--ss-bg);color:var(--ss-ink);
  box-shadow:0 0 72px -16px rgba(15,23,42,.44),0 0 24px -12px rgba(15,23,42,.18);
  padding-block-start:env(safe-area-inset-top,0px);
  font:12px/1.6 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;
  transform:translateX(var(--ss-slide));
  transition:transform .3s cubic-bezier(.4,0,.2,1);will-change:transform}
.ss-panel[dir="ltr"]{--ss-slide:-100%}
.ss-panel--in{transform:translateX(0)}
.ss-panel *{box-sizing:border-box}
.ss-head{display:flex;align-items:center;gap:9px;padding:14px 16px;border-bottom:1px solid var(--ss-line);
  flex:none;background:var(--ss-bg)}
.ss-title{font-weight:800;font-size:14.5px;letter-spacing:-.01em}
.ss-count{font-size:10.5px;color:var(--ss-muted);background:var(--ss-tint);border:1px solid var(--ss-line);
  border-radius:999px;padding:1px 8px;font-weight:600}
.ss-spacer{flex:1}
.ss-dot{width:7px;height:7px;border-radius:50%;flex:none}
.ss-dot--saving{background:#f59e0b}
.ss-dot--saved{background:#22c55e}
.ss-dot--error{background:#ef4444}
.ss-status{font-size:10.5px;color:var(--ss-muted)}
.ss-editor-link{font-size:10px;font-weight:700;color:var(--ss-muted);text-decoration:none;white-space:nowrap;
  border:1px solid var(--ss-line);border-radius:999px;padding:3px 8px;transition:color .14s,border-color .14s,background .14s}
.ss-editor-link:hover{color:var(--ss-ink);border-color:var(--ss-accent);background:var(--ss-hover)}
.ss-editor-link:focus-visible{outline:2px solid var(--ss-accent);outline-offset:2px}
.ss-close{border:0;background:transparent;color:var(--ss-muted);font-size:18px;line-height:1;cursor:pointer;
  width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:9px;padding:0;
  transition:background .14s,color .14s}
.ss-close:hover{background:var(--ss-hover);color:var(--ss-ink)}
.ss-close:focus-visible{outline:2px solid var(--ss-accent);outline-offset:1px}
.ss-tools{display:flex;gap:8px;padding:11px 16px;border-bottom:1px solid var(--ss-line);flex:none}
.ss-search{flex:1;min-width:0;padding:8px 11px;border:1px solid var(--ss-line);border-radius:10px;
  background:var(--ss-field);color:var(--ss-ink);font:inherit;transition:border-color .14s}
.ss-search::placeholder{color:var(--ss-muted);opacity:.85}
.ss-search:focus{outline:2px solid var(--ss-accent);outline-offset:-1px}
/* One column at every width: the panel is 560px, so a 190px side nav would
   leave too little room for a label and its control. Navigation becomes a
   horizontal strip of group chips with the family name inline before each
   block, which survives the narrowest phone without clipping. */
.ss-layout{display:flex;flex-direction:column;min-height:0;flex:1}
.ss-nav{display:flex;align-items:center;gap:6px;flex:none;
  overflow-x:auto;overflow-y:hidden;overscroll-behavior:contain;
  padding:8px 10px;border-block-end:1px solid var(--ss-line);background:var(--ss-field)}
.ss-nav-section{display:inline-flex;align-items:center;flex:none;white-space:nowrap;
  font-size:10px;font-weight:800;color:var(--ss-muted);
  padding-inline:10px 4px;margin-inline-start:4px;border-inline-start:1px solid var(--ss-line)}
.ss-nav-section:first-child{border-inline-start:0;margin-inline-start:0;padding-inline-start:2px}
.ss-nav-item{display:inline-flex;align-items:center;gap:5px;width:auto;white-space:nowrap;flex:none;
  padding:5px 9px;min-height:30px;border:0;border-radius:8px;
  background:transparent;color:var(--ss-muted);font:inherit;text-align:start;cursor:pointer;
  transition:background .13s,color .13s}
.ss-nav-item:hover{background:var(--ss-hover);color:var(--ss-ink)}
.ss-nav-item--active{background:var(--ss-hover);color:var(--ss-ink);font-weight:600}
.ss-body{overflow:auto;padding:14px 14px calc(14px + var(--safe-bottom,0px));
  overscroll-behavior:contain;background:var(--ss-tint)}
.ss-section{margin-block-end:14px;border:1px solid var(--ss-line);border-radius:14px;
  background:var(--ss-bg);overflow:hidden}
.ss-section:last-child{margin-block-end:0}
.ss-section-title{margin:0;font-size:14.5px;font-weight:800;letter-spacing:-.01em;
  padding:13px 15px;border-block-end:1px solid var(--ss-line)}
.ss-section-desc{margin:0;padding:11px 15px 0;color:var(--ss-muted);font-size:11px;
  line-height:1.75;white-space:pre-line}
.ss-group{background:transparent;border:0;border-radius:0;margin-block-end:0;overflow:visible}
.ss-group+.ss-group{border-block-start:1px solid var(--ss-line)}
.ss-group-head{display:flex;align-items:center;gap:8px;width:100%;padding:11px 15px;border:0;
  background:transparent;color:var(--ss-ink);font:inherit;font-weight:700;text-align:start;
  cursor:pointer;transition:background .13s}
.ss-group-head:hover{background:var(--ss-hover)}
.ss-group-head:focus-visible{outline:2px solid var(--ss-accent);outline-offset:-2px}
.ss-caret{width:9px;flex:none;transition:transform .14s;color:var(--ss-muted);font-size:13px;line-height:1}
.ss-caret--open{transform:rotate(90deg)}
.ss-badge{display:inline-flex;align-items:center;justify-content:center;height:17px;padding:0 7px;border-radius:999px;
  border:1px solid transparent;font:700 9.5px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.03em;direction:ltr;flex:none}
.ss-badge--HTML{background:var(--ss-html-bg);color:var(--ss-html-ink);border-color:var(--ss-html-line)}
.ss-badge--CSS{background:var(--ss-css-bg);color:var(--ss-css-ink);border-color:var(--ss-css-line)}
.ss-badge--JS{background:var(--ss-js-bg);color:var(--ss-js-ink);border-color:var(--ss-js-line)}
.ss-group-count{margin-inline-start:auto;color:var(--ss-muted);font-size:10px;font-weight:700;
  background:var(--ss-tint);border-radius:999px;padding:1px 7px;min-width:22px;text-align:center}
.ss-group-desc{margin:0;padding:2px 15px 0;color:var(--ss-muted);font-size:11px;line-height:1.7}
.ss-fields{padding:0 15px 13px}
/* The field is a grid: label on the inline-start side and its control on the
   inline-end side share row 1, then the description spans both columns on row 2.
   Keeping the copy full-width is what stops a 150-character description from
   wrapping into five narrow lines. A control that declares display:block (the
   textarea / collection editor) takes a row of its own. */
.ss-field{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;
  gap:5px 14px;padding:11px 0;border-block-start:1px solid var(--ss-line)}
.ss-field:first-child{border-block-start:0}
.ss-label{font-weight:650;font-size:12.5px;display:flex;flex-wrap:wrap;align-items:baseline;
  gap:2px 7px;line-height:1.5;min-width:0}
.ss-id{color:var(--ss-muted);font:9.5px ui-monospace,SFMono-Regular,Menlo,monospace;direction:ltr;
  unicode-bidi:isolate;opacity:.72}
.ss-desc{grid-column:1 / -1;margin:0;color:var(--ss-muted);font-size:11px;line-height:1.68}
.ss-note{grid-column:1 / -1;color:var(--ss-muted);font-size:10px;opacity:.9}
.ss-control{display:flex;align-items:center;gap:6px;margin-block-start:0;flex-wrap:nowrap;
  justify-self:end;justify-content:flex-end}
.ss-field > .ss-control[style*="block"]{grid-column:1 / -1;justify-self:stretch;flex-wrap:wrap}
.ss-input,.ss-select,.ss-textarea{padding:7px 9px;border:1px solid var(--ss-line);border-radius:9px;
  background:var(--ss-field);color:var(--ss-ink);font:inherit;max-width:100%;transition:border-color .14s}
.ss-input,.ss-select{width:min(240px,100%)}
/* The panel is portalled onto <body>, so the storefront's own form rules reach
   its controls. Two of them win on specificity no matter how many classes are
   stacked here: 02-generic/dark.scss paints every field on the page through
   html.dark input:not([type=button]):not([type=submit]) — (0,3,2) — and the
   forms layer sets a 16px font with !important. That is how the search field
   ended up in the store's surface colour with the store's ink placeholder.
   The dev panel is a tool, not storefront chrome: it must look the same in
   every store, and it cannot know what a merchant's stylesheet does. So these
   declarations are !important, and they are the ONLY ones in this file. */
.ss-panel .ss-search,.ss-panel .ss-input,.ss-panel .ss-select,.ss-panel .ss-textarea,.ss-panel .ss-num{
  appearance:none !important;-webkit-appearance:none !important;
  background-image:none !important;box-shadow:none !important;
  background-color:var(--ss-field) !important;color:var(--ss-ink) !important;
  border:1px solid var(--ss-line) !important;border-radius:9px !important;
  font:inherit !important;font-size:12px !important;line-height:1.6 !important;
  min-height:0 !important;padding:7px 9px !important}
.ss-panel .ss-search{width:100% !important;padding:8px 11px !important;border-radius:10px !important}
.ss-panel .ss-search::placeholder,.ss-panel .ss-input::placeholder,.ss-panel .ss-textarea::placeholder{
  color:var(--ss-muted) !important;opacity:.85 !important}
.ss-panel .ss-search::-webkit-search-decoration,
.ss-panel .ss-search::-webkit-search-cancel-button{-webkit-appearance:none !important;appearance:none !important}
.ss-panel .ss-close,.ss-panel .ss-switch,.ss-panel .ss-reset,.ss-panel .ss-nav-item,
.ss-panel .ss-group-head,.ss-panel .ss-editor-link{
  background-image:none !important;box-shadow:none !important;min-height:0 !important;
  font-family:inherit !important;text-transform:none !important;letter-spacing:normal !important;
  text-decoration:none !important;text-shadow:none !important}
.ss-panel .ss-close{background-color:transparent !important;color:var(--ss-muted) !important}
.ss-num{width:110px}
.ss-bool{width:86px}
.ss-video{display:block;width:min(320px,100%);max-height:180px;margin-top:6px;border-radius:9px;background:#000}
.ss-input:hover,.ss-select:hover,.ss-textarea:hover{border-color:var(--ss-accent)}
.ss-input:focus,.ss-select:focus,.ss-textarea:focus{outline:2px solid var(--ss-accent);outline-offset:-1px;border-color:transparent}
.ss-textarea{width:100%;min-height:96px;font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;direction:ltr;text-align:start;resize:vertical}
.ss-switch{width:36px;height:21px;flex:none;padding:0;position:relative;border-radius:999px;border:1px solid var(--ss-line);
  background:var(--ss-field);cursor:pointer;transition:background .16s}
.ss-switch::after{content:'';position:absolute;top:2px;inset-inline-start:2px;width:15px;height:15px;border-radius:50%;
  background:var(--ss-muted);transition:inset-inline-start .16s,background .16s}
.ss-switch[aria-checked="true"]{background:var(--ss-accent);border-color:transparent}
.ss-switch[aria-checked="true"]::after{inset-inline-start:17px;background:#fff}
.ss-hex{width:96px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;direction:ltr;text-align:center}
.ss-swatch{appearance:none;-webkit-appearance:none;width:30px;height:30px;flex:none;padding:0;cursor:pointer;border-radius:8px;
  border:1px solid var(--ss-line);background:transparent;box-shadow:inset 0 0 0 1px rgba(128,128,128,.32)}
.ss-swatch::-webkit-color-swatch-wrapper{padding:0}
.ss-swatch::-webkit-color-swatch{border:0;border-radius:7px}
.ss-swatch::-moz-color-swatch{border:0;border-radius:7px}
.ss-reset{border:1px solid var(--ss-line);border-radius:7px;background:transparent;color:var(--ss-muted);
  font-size:10px;padding:4px 7px;cursor:pointer;flex:none}
.ss-reset:hover{color:var(--ss-ink);background:var(--ss-hover)}
/* The dropdown keeps its native arrow: the platform draws it on the correct
   side for the current direction, which a hand-drawn chevron would get wrong
   in one of the two. */
.ss-select{width:min(260px,100%);cursor:pointer}
.ss-range{flex:0 1 auto;min-width:80px;width:min(150px,38vw);cursor:pointer;background:transparent;
  accent-color:var(--ss-accent)}
.ss-unit{flex:none;min-width:14px;color:var(--ss-muted);font-size:10px}
.ss-chip{display:inline-flex;align-items:center;height:17px;padding:0 7px;border-radius:999px;flex:none;
  background:var(--ss-tint);border:1px solid var(--ss-line);color:var(--ss-muted);
  font:700 9.5px/1 system-ui,-apple-system,sans-serif}
.ss-hidden-note{margin:0;padding:0 15px 10px;color:var(--ss-muted);font-size:10px;line-height:1.6}
.ss-thumb{width:64px;height:44px;flex:none;border-radius:8px;border:1px solid var(--ss-line);
  background-color:var(--ss-field);background-size:cover;background-position:center;background-repeat:no-repeat}
.ss-btn{border:1px solid var(--ss-line);border-radius:8px;background:var(--ss-field);color:var(--ss-ink);
  font:inherit;font-size:11px;padding:6px 10px;cursor:pointer;flex:none}
.ss-btn:hover{background:var(--ss-hover)}
.ss-btn:disabled{opacity:.6;cursor:progress}
.ss-file{display:none}
.ss-note{color:var(--ss-muted);font-size:10px}
.ss-error{color:var(--ss-js-ink);font-size:10px}
.ss-empty{padding:26px 12px;text-align:center;color:var(--ss-muted)}
.ss-top-error{margin:0 14px 8px;padding:7px 9px;border-radius:8px;background:rgba(239,68,68,.12);color:#ef4444;font-size:11px}
@media (max-width:600px){
  /* The panel is already full-bleed below 560px; only the chrome tightens. */
  .ss-fab{inset-inline-start:10px;bottom:calc(84px + var(--safe-bottom,0px))}
  /* one column: the control sits under its label, full width */
  .ss-field{grid-template-columns:minmax(0,1fr);gap:7px}
  .ss-field > .ss-control{grid-column:1;justify-self:stretch;justify-content:flex-start;max-width:none}
  .ss-input,.ss-select{width:100%}
  .ss-num{width:96px}
  /* thumb-sized tap targets: the panel is used one-handed */
  .ss-panel .ss-search,.ss-panel .ss-input,.ss-panel .ss-select{min-height:40px !important;padding:9px 11px !important}
  .ss-close{width:34px;height:34px}
  .ss-nav-item{min-height:32px}
  .ss-switch{width:40px;height:23px}
  .ss-switch::after{width:17px;height:17px}
  .ss-switch[aria-checked="true"]::after{inset-inline-start:19px}
}
@media (prefers-reduced-motion:reduce){
  .ss-scrim,.ss-panel{transition-duration:1ms}
  .ss-caret,.ss-switch,.ss-switch::after,.ss-fab,.ss-input,.ss-search,.ss-close,.ss-nav-item,.ss-range{transition-duration:1ms}
}
`;

let manifestPromise: Promise<RawManifest> | null = null;

/** One fetch per page. Browser-only: a module-level promise is illegal in SSR. */
function loadManifest(): Promise<RawManifest> {
  if (typeof window === 'undefined') return Promise.reject(new Error('SettingsStudio is browser-only'));
  manifestPromise ??= fetch(`${import.meta.env.BASE_URL}twilight.json`, { cache: 'no-store' }).then(
    async (response) => {
      if (!response.ok) throw new Error(`twilight.json — HTTP ${response.status}`);
      return (await response.json()) as RawManifest;
    }
  );
  return manifestPromise;
}

function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

/** The editor frames the storefront; its preview pane owns that surface. */
function inEditorFrame(): boolean {
  try {
    return window.frameElement?.hasAttribute(EDITOR_FRAME_ATTR) ?? false;
  } catch {
    return false;
  }
}

type Status = 'idle' | 'saving' | 'saved' | 'error';
const STATUS_LABEL: Record<Status, string> = {
  idle: '',
  saving: 'جارٍ الحفظ',
  saved: 'محفوظ',
  error: 'فشل الحفظ',
};

function Badge({ tech }: { tech: Tech }) {
  return (
    <span className={`ss-badge ss-badge--${tech}`} dir="ltr">
      {tech}
    </span>
  );
}

interface ControlProps {
  field: StudioField;
  onChange: (value: unknown) => void;
  onReset: () => void;
}

/**
 * A bounded number: slider for the feel, box for the exact value.
 *
 * The box keeps a local draft and commits on blur or Enter, because clamping
 * on every keystroke makes the field unusable — typing `16` into a field whose
 * minimum is `6` would snap to `6` after the first character. Out-of-range
 * input is clamped to the manifest's bounds, so a value the theme cannot use
 * never reaches the store.
 */
function RangeControl({ field, onChange, onReset }: ControlProps) {
  const min = field.min ?? 0;
  const max = field.max ?? 100;
  const raw = typeof field.value === 'number' ? field.value : Number(field.value);
  const value = Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : min;
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = (text: string) => {
    const parsed = Number(text);
    if (text.trim() === '' || !Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const next = Math.min(max, Math.max(min, parsed));
    setDraft(String(next));
    if (next !== value) onChange(next);
  };

  return (
    <div className="ss-control">
      <input
        className="ss-range"
        type="range"
        min={min}
        max={max}
        step={field.step ?? 1}
        value={value}
        aria-label={field.label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <input
        className="ss-input ss-num"
        type="number"
        min={min}
        max={max}
        step={field.step ?? 1}
        value={draft}
        dir="ltr"
        aria-label={`${field.label} — قيمة رقمية`}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit((event.target as HTMLInputElement).value);
        }}
      />
      {field.unit && <span className="ss-unit">{field.unit}</span>}
      {field.overridden && (
        <button type="button" className="ss-reset" onClick={onReset}>
          إعادة
        </button>
      )}
    </div>
  );
}

function ColorControl({ field, onChange, onReset }: ControlProps) {
  const hex = normalizeHex(field.value);
  const [text, setText] = useState(hex);
  useEffect(() => setText(hex), [hex]);
  return (
    <div className="ss-control">
      <input
        className="ss-swatch"
        type="color"
        value={hex || '#000000'}
        aria-label={field.label}
        onChange={(event) => onChange(event.target.value)}
      />
      <input
        className="ss-input ss-hex"
        type="text"
        value={text}
        dir="ltr"
        aria-label={`${field.label} — hex`}
        onChange={(event) => {
          setText(event.target.value);
          const parsed = parseHexInput(event.target.value);
          if (parsed) onChange(parsed);
        }}
        onBlur={() => setText(hex)}
      />
      {field.overridden && (
        <button type="button" className="ss-reset" onClick={onReset}>
          إعادة
        </button>
      )}
    </div>
  );
}

function CollectionControl({ field, onChange, onReset }: ControlProps) {
  const [draft, setDraft] = useState(() => JSON.stringify(field.value ?? [], null, 2));
  const [error, setError] = useState('');
  useEffect(() => {
    setDraft(JSON.stringify(field.value ?? [], null, 2));
    setError('');
  }, [field.value]);

  const apply = () => {
    try {
      const parsed: unknown = JSON.parse(draft);
      if (!Array.isArray(parsed)) throw new Error('القيمة يجب أن تكون قائمة');
      const max = field.max;
      if (typeof max === 'number' && parsed.length > max) throw new Error(`الحد الأقصى ${max} عناصر`);
      setError('');
      onChange(parsed);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'JSON غير صالح');
    }
  };

  return (
    <div className="ss-control" style={{ display: 'block' }}>
      <textarea
        className="ss-textarea"
        value={draft}
        dir="ltr"
        aria-label={`${field.label} — JSON`}
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className="ss-control">
        <button type="button" className="ss-reset" onClick={apply}>
          تطبيق القائمة
        </button>
        {field.overridden && (
          <button type="button" className="ss-reset" onClick={onReset}>
            إعادة
          </button>
        )}
        {error && <span className="ss-error">{error}</span>}
      </div>
    </div>
  );
}

/**
 * A picked file is POSTed to the engine's own dev asset endpoint, which stores
 * it under `twilight-preview-assets/` and answers with a short URL. That is the
 * same route the engine's built-in editor uses, so:
 *
 *  - the preview state holds a URL, not a picture — it has a 2 MB ceiling and a
 *    base64 image would spend all of it on one string;
 *  - the file survives a reload, and every tab resolves it the same way;
 *  - the accepted types and the size ceiling are the server's, not invented here.
 */
const IMAGE_ENDPOINT = `${ENDPOINT}/image`;
const MAX_UPLOAD = 5 * 1024 * 1024;
const UPLOAD_TYPES = /^image\/(?:png|jpeg|webp|gif|avif)$/;

function ImageControl({ field, onChange, onReset }: ControlProps) {
  const src = imageValue(field.value);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    if (!UPLOAD_TYPES.test(file.type)) {
      setError('الصيغة غير مدعومة — PNG أو JPG أو WebP أو GIF أو AVIF');
      return;
    }
    if (file.size > MAX_UPLOAD) {
      setError(`الحد ${Math.round(MAX_UPLOAD / 1024 / 1024)} ميجابايت — صغّر الصورة ثم أعد المحاولة`);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(IMAGE_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': file.type },
        body: file,
      });
      if (!response.ok) throw new Error((await response.text()) || `HTTP ${response.status}`);
      const payload = (await response.json()) as { url?: unknown };
      if (typeof payload.url !== 'string' || !payload.url) throw new Error('لم يُعِد الخادم رابطًا');
      setError('');
      onChange(payload.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="ss-control">
        {src && (
          <span
            className="ss-thumb"
            aria-hidden="true"
            style={{ backgroundImage: `url("${src.replace(/["\\]/g, '')}")` }}
          />
        )}
        <input
          className="ss-input"
          type="text"
          dir="ltr"
          value={src}
          placeholder="https://…/photo.jpg"
          aria-label={field.label}
          onChange={(event) => {
            setError('');
            onChange(event.target.value);
          }}
        />
        <button
          type="button"
          className="ss-btn"
          disabled={busy}
          onClick={() => picker.current?.click()}
        >
          {busy ? 'جارٍ الرفع…' : 'رفع صورة'}
        </button>
        <input
          ref={picker}
          className="ss-file"
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          aria-label={`${field.label} — ملف من الجهاز`}
          onChange={(event) => {
            const file = event.target.files?.[0];
            /* Clear first: picking the same file twice must fire again. */
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
        {field.overridden && (
          <button type="button" className="ss-reset" onClick={onReset}>
            إزالة
          </button>
        )}
      </div>
      {error && <span className="ss-error">{error}</span>}
    </>
  );
}

/** A video setting stores a URL in Twilight; show it as a URL field + player. */
function VideoControl({ field, onChange, onReset }: ControlProps) {
  const src = typeof field.value === 'string' ? field.value.trim() : '';
  const [draft, setDraft] = useState(src);
  useEffect(() => setDraft(src), [src]);
  return (
    <div>
      <div className="ss-control">
        <input
          className="ss-input"
          type="url"
          dir="ltr"
          value={draft}
          placeholder="https://…/clip.mp4"
          aria-label={field.label}
          onChange={(event) => {
            setDraft(event.target.value);
            onChange(event.target.value);
          }}
        />
        {field.overridden && (
          <button type="button" className="ss-reset" onClick={onReset}>
            إعادة
          </button>
        )}
      </div>
      {src && <video className="ss-video" src={src} controls preload="metadata" />}
    </div>
  );
}

function FieldControl({ field, onChange, onReset }: ControlProps) {
  switch (field.control) {
    case 'switch':
      return (
        <div className="ss-control">
          <button
            type="button"
            className="ss-switch"
            role="switch"
            aria-checked={field.value === true}
            aria-label={field.label}
            onClick={() => onChange(field.value !== true)}
          />
          <span className="ss-note">{field.value === true ? 'مفعّل' : 'متوقف'}</span>
          {field.overridden && (
            <button type="button" className="ss-reset" onClick={onReset}>
              إعادة
            </button>
          )}
        </div>
      );
    case 'color':
      return <ColorControl field={field} onChange={onChange} onReset={onReset} />;
    case 'image':
      return <ImageControl field={field} onChange={onChange} onReset={onReset} />;
    case 'video':
      return <VideoControl field={field} onChange={onChange} onReset={onReset} />;
    case 'collection':
      return <CollectionControl field={field} onChange={onChange} onReset={onReset} />;
    case 'select': {
      /* A closed set gets a real dropdown. The previous free text box let a
         merchant type `semibold` into a field that only understands
         `theme|600|700|800`, and the value was saved as-is. */
      const current = serializeStudioValue(field.value);
      const known = field.options.some((option) => option.value === current);
      /* A store can hold a value that is no longer in the manifest. It is
         shown as its own entry so the select does not silently jump to the
         first option and rewrite the saved setting. */
      const legacy = current !== '' && !known;
      return (
        <div className="ss-control">
          <select
            className="ss-input ss-select"
            value={current}
            aria-label={field.label}
            onChange={(event) => {
              if (event.target.value !== current) onChange(event.target.value);
            }}
          >
            {legacy && <option value={current}>{`قيمة محفوظة: ${current}`}</option>}
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label || option.value}
              </option>
            ))}
          </select>
          {field.overridden && (
            <button type="button" className="ss-reset" onClick={onReset}>
              إعادة
            </button>
          )}
        </div>
      );
    }
    case 'range':
      return <RangeControl field={field} onChange={onChange} onReset={onReset} />;
    case 'number':
      return (
        <div className="ss-control">
          <input
            className="ss-input ss-num"
            type="number"
            value={typeof field.value === 'number' ? field.value : ''}
            min={field.min}
            max={field.max}
            step={field.step}
            aria-label={field.label}
            onChange={(event) => {
              if (event.target.value === '') return;
              const parsed = Number(event.target.value);
              if (Number.isFinite(parsed)) onChange(parsed);
            }}
          />
          {field.unit && <span className="ss-unit">{field.unit}</span>}
          {field.overridden && (
            <button type="button" className="ss-reset" onClick={onReset}>
              إعادة
            </button>
          )}
        </div>
      );
    default:
      return (
        <div className="ss-control">
          <input
            className="ss-input"
            type="text"
            value={String(field.value ?? '')}
            dir={field.format === 'color' || field.format === 'url' ? 'ltr' : undefined}
            aria-label={field.label}
            onChange={(event) => onChange(event.target.value)}
          />
          {field.overridden && (
            <button type="button" className="ss-reset" onClick={onReset}>
              إعادة
            </button>
          )}
        </div>
      );
  }
}

export interface SettingsStudioProps {
  /** `devSchema.preview` — the state the server rendered this page with. */
  preview?: PreviewState | null;
  /**
   * The store's own saved `theme.settings`, i.e. the layer the preview state is
   * merged OVER on the server (`__root.tsx`: `{ ...saved, ...preview.settings }`).
   * Without it a live apply would have to treat every key the preview does not
   * mention as a theme default, which would quietly undo the merchant's saved
   * design the first time they touched one field.
   */
  base?: Record<string, unknown> | null;
}

export function SettingsStudio({ preview, base }: SettingsStudioProps) {
  const mounted = useMounted();
  const [open, setOpen] = useState(false);
  const [manifest, setManifest] = useState<RawManifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [dark, setDark] = useState(false);
  const [dir, setDir] = useState<'rtl' | 'ltr'>('rtl');
  const [status, setStatus] = useState<Status>('idle');
  const [saveError, setSaveError] = useState('');
  const [state, setState] = useState<PreviewState>(() => toState(preview));
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  /* Side-panel presentation.
     `open` keeps the panel mounted for the whole lifecycle so the exit
     transition can play; `entered` is the target position (false = parked off
     the inline-start edge). */
  const [entered, setEntered] = useState(false);

  const stateRef = useRef(state);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(false);
  const anchors = useRef<Record<string, HTMLDivElement | null>>({});
  const panelRef = useRef<HTMLElement | null>(null);
  const fabRef = useRef<HTMLButtonElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOpen = useRef(false);
  const baseRef = useRef<Record<string, unknown>>(base ?? {});
  baseRef.current = base ?? {};

  /**
   * Paint the change NOW, before the POST comes back.
   *
   * The engine does merge the preview into `theme.settings` and the layout
   * re-applies the custom properties, but that path is a websocket round trip
   * through a module invalidation — and when it is slow, or the tab missed the
   * event, the merchant sees a panel that accepts input and a store that does
   * not move. This writes the same custom properties through the same
   * `applyGlobalSettings` the server render uses, so the two can never
   * disagree, and it is a no-op when the engine already wrote them.
   */
  const applyLive = useCallback((next: PreviewState) => {
    applyGlobalSettings(readGlobalSettings({ ...baseRef.current, ...next.settings }));
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    inFlight.current = true;
    setStatus('saving');
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ state: { ...stateRef.current, enabled: true }, from: SOURCE }),
      });
      if (!response.ok) throw new Error((await response.text()) || `HTTP ${response.status}`);
      setStatus('saved');
      setSaveError('');
    } catch (error) {
      setStatus('error');
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      inFlight.current = false;
    }
  }, []);

  const schedule = useCallback(() => {
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY);
  }, [flush]);

  const change = useCallback(
    (id: string, value: unknown) => {
      const next = withSettingValue(stateRef.current, id, value);
      stateRef.current = next;
      setState(next);
      applyLive(next);
      schedule();
    },
    [applyLive, schedule]
  );

  const reset = useCallback(
    (id: string) => {
      const next = withoutSettingValue(stateRef.current, id);
      stateRef.current = next;
      setState(next);
      applyLive(next);
      schedule();
    },
    [applyLive, schedule]
  );

  useEffect(() => {
    const hot = import.meta.hot;
    /* A partial HMR shim (test runners provide one) has `on` but no `off`;
       subscribing without being able to unsubscribe would leak a listener
       across every remount, so only wire it up when both exist. */
    if (!hot || typeof hot.on !== 'function' || typeof hot.off !== 'function') return;
    const onPreview = (payload: unknown) => {
      const data = payload as { state?: unknown; from?: string | null } | null;
      if (!data || data.from === SOURCE) return;
      if (!data.state || typeof data.state !== 'object') return;
      if (timer.current || inFlight.current) return;
      const next = toState(data.state);
      stateRef.current = next;
      setState(next);
      applyLive(next);
    };
    hot.on('twilight:preview', onPreview);
    return () => hot.off('twilight:preview', onPreview);
  }, [applyLive]);

  useEffect(() => {
    const root = document.documentElement;
    const read = () => {
      setDark(root.classList.contains('dark'));
      setDir(root.dir === 'ltr' ? 'ltr' : 'rtl');
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ['class', 'dir'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open || manifest) return;
    let alive = true;
    loadManifest()
      .then((value) => {
        if (!alive) return;
        setManifest(value);
        setManifestError(null);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        manifestPromise = null;
        setManifestError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      alive = false;
    };
  }, [open, manifest]);

  /* --- panel lifecycle -------------------------------------------------- */

  const openPanel = useCallback(() => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    /* The store was painted from the saved preview before this component
       mounted; re-assert it so opening the panel can never show the merchant
       stale values in a page that is already one edit behind. */
    applyLive(stateRef.current);
    setOpen(true);
  }, [applyLive]);

  const closePanel = useCallback(() => {
    setEntered(false);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    /* One frame after the transition ends, unmount so the trigger returns. */
    closeTimer.current = setTimeout(() => setOpen(false), 320);
  }, []);

  /* Mount off-screen, then flip on the next frame so the browser has a
     previous value to transition from. */
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    []
  );

  /* Escape closes, and the page behind must not scroll while the panel is up.
     The scroll guard is the scrim's own `touch-action:none` plus the two
     non-passive listeners below. It deliberately does NOT set
     `overflow:hidden` on <html>: that is what used to reset the page scroll the
     moment the panel opened, so a merchant who was halfway down the store came
     back to the top of it every time they reached for a setting. */
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      closePanel();
    };
    document.addEventListener('keydown', onKey);

    /* React registers wheel/touchmove passively at the root, so
       `preventDefault()` inside an `onWheel` prop is ignored — the listener has
       to be native and explicitly non-passive to actually stop the scroll. */
    const scrim = scrimRef.current;
    const swallow = (event: Event) => event.preventDefault();
    scrim?.addEventListener('wheel', swallow, { passive: false });
    scrim?.addEventListener('touchmove', swallow, { passive: false });
    return () => {
      document.removeEventListener('keydown', onKey);
      scrim?.removeEventListener('wheel', swallow);
      scrim?.removeEventListener('touchmove', swallow);
    };
  }, [open, closePanel]);

  /* Focus moves into the panel on open and back to the trigger on close.
     The panel itself takes focus — focusing the search field would pop the
     mobile keyboard before the merchant has asked for it. */
  useEffect(() => {
    if (entered) panelRef.current?.focus({ preventScroll: true });
  }, [entered]);

  useEffect(() => {
    if (wasOpen.current && !open) fabRef.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  const sections: StudioSection[] = useMemo(
    () => (manifest ? collectStudio(manifest, state) : []),
    [manifest, state]
  );

  const targets = useMemo(() => (manifest ? conditionTargets(manifest) : {}), [manifest]);

  const total = useMemo(
    () => sections.reduce((sum, section) => sum + section.groups.reduce((n, group) => n + group.fields.length, 0), 0),
    [sections]
  );

  const needle = query.trim().toLowerCase();
  const shown: StudioSection[] = useMemo(() => {
    if (!needle) return sections;
    return sections
      .map((section) => ({
        ...section,
        groups: section.groups
          .map((group) => ({
            ...group,
            fields: group.fields.filter(
              (field) =>
                field.label.toLowerCase().includes(needle) ||
                field.id.toLowerCase().includes(needle) ||
                field.description.toLowerCase().includes(needle) ||
                group.title.toLowerCase().includes(needle) ||
                (group.tech ?? '').toLowerCase().includes(needle)
            ),
          }))
          .filter((group) => group.fields.length > 0),
      }))
      .filter((section) => section.groups.length > 0);
  }, [sections, needle]);

  if (!mounted || inEditorFrame()) return null;

  const theme = dark ? DARK : LIGHT;
  const jump = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: true }));
    requestAnimationFrame(() => anchors.current[key]?.scrollIntoView({ block: 'start' }));
  };

  /* Read at render time, guarded for SSR: the link is only meaningful in a
     browser, and the panel is only ever opened in one. */
  const editorPath =
    typeof window === 'undefined' ? '' : `${window.location.pathname}${window.location.search}`;
  const panelClass = `ss-panel${entered ? ' ss-panel--in' : ''}`;

  return createPortal(
    <>
      <style>{CSS}</style>
      {open ? (
        <>
          <div
            ref={scrimRef}
            className={`ss-scrim${entered ? ' ss-scrim--in' : ''}`}
            onClick={closePanel}
            aria-hidden="true"
          />
          <section
            className={panelClass}
            style={theme}
            dir={dir}
            role="dialog"
            aria-modal="true"
            aria-label="إعدادات الثيم"
            tabIndex={-1}
            ref={panelRef}
          >
            <header className="ss-head">
              <span className="ss-title">إعدادات الثيم</span>
              <span className="ss-count">{total ? `${total} إعدادًا` : ''}</span>
              <span className="ss-spacer" />
              {status !== 'idle' && (
                <>
                  <span className={`ss-dot ss-dot--${status}`} />
                  <span className="ss-status">{STATUS_LABEL[status]}</span>
                </>
              )}
              {/* The block editor is a different job (drag the homepage's
                  sections), so it stays a labelled link inside the panel
                  instead of a second unlabelled gear floating over the store.
                  It opens in a new tab: navigating this one away is what made
                  the store "go back to its beginning". */}
              <a
                className="ss-editor-link"
                href={`/__twilight/editor?path=${encodeURIComponent(editorPath)}`}
                target="_blank"
                rel="noreferrer"
                title="محرر ترتيب أقسام الصفحة الرئيسية"
              >
                محرر التخطيط ↗
              </a>
              <button type="button" className="ss-close" onClick={closePanel} aria-label="إغلاق لوحة الإعدادات">
                ×
              </button>
            </header>

          <div className="ss-tools">
            <input
              className="ss-search"
              type="search"
              value={query}
              placeholder="ابحث عن إعداد أو مجموعة…"
              aria-label="بحث في الإعدادات"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          {manifestError && <p className="ss-top-error">تعذّر تحميل twilight.json — {manifestError}</p>}
          {status === 'error' && saveError && <p className="ss-top-error">{saveError}</p>}

          <div className="ss-layout">
            <nav className="ss-nav" aria-label="مجموعات الإعدادات">
              {!manifest && !manifestError && <div className="ss-empty">جارٍ التحميل…</div>}
              {shown.map((section) => (
                <Fragment key={`nav-${section.key}`}>
                  <div className="ss-nav-section">{section.title}</div>
                  {section.groups.map((group) => (
                    <button
                      type="button"
                      key={`nav-${group.key}`}
                      className={`ss-nav-item${expanded[group.key] ? ' ss-nav-item--active' : ''}`}
                      onClick={() => jump(group.key)}
                    >
                      {group.tech && <Badge tech={group.tech} />}
                      <span>{group.title}</span>
                    </button>
                  ))}
                </Fragment>
              ))}
            </nav>

            <div className="ss-body">
              {manifest && shown.length === 0 && (
                <div className="ss-empty">{needle ? 'لا نتائج' : 'لا توجد إعدادات'}</div>
              )}
              {shown.map((section) => (
                <section className="ss-section" key={`section-${section.key}`}>
                  <h3 className="ss-section-title">{section.title}</h3>
                  {section.description && <p className="ss-section-desc">{section.description}</p>}
                  {section.groups.map((group, groupIndex) => {
                    const key = group.key;
                    const isOpen = !!needle || (expanded[key] ?? groupIndex === 0);
                    /* A gated field is hidden exactly as the hosted editor
                       hides it — unless the merchant is searching, in which
                       case an explicit query beats the gate. */
                    const visible = needle
                      ? group.fields
                      : group.fields.filter((field) => !field.hidden);
                    const hiddenCount = group.fields.length - visible.length;
                    return (
                      <div
                        className="ss-group"
                        key={`group-${key}`}
                        ref={(node) => {
                          anchors.current[key] = node;
                        }}
                      >
                        <button
                          type="button"
                          className="ss-group-head"
                          aria-expanded={isOpen}
                          onClick={() => setExpanded((prev) => ({ ...prev, [key]: !isOpen }))}
                        >
                          <span className={`ss-caret${isOpen ? ' ss-caret--open' : ''}`} aria-hidden="true">
                            ›
                          </span>
                          <span>{group.title}</span>
                          {group.advanced && <span className="ss-chip">متقدم</span>}
                          {group.tech && <Badge tech={group.tech} />}
                          <span className="ss-group-count">{visible.length}</span>
                        </button>
                        {isOpen && (
                          <>
                            {group.description && <p className="ss-group-desc">{group.description}</p>}
                            {hiddenCount > 0 && (
                              <p className="ss-hidden-note">
                                {hiddenCount} إعداد مخفي — يظهر بعد تغيير الإعداد المرتبط به.
                              </p>
                            )}
                            <div className="ss-fields">
                              {visible.map((field) => (
                                <div className="ss-field" key={field.id}>
                                  <div className="ss-label">
                                    {field.label}
                                    <span className="ss-id">{field.id}</span>
                                  </div>
                                  <FieldControl
                                    field={field}
                                    onChange={(value) => change(field.id, value)}
                                    onReset={() => reset(field.id)}
                                  />
                                  {/* Full width under the row: the copy keeps a
                                      readable measure instead of being squeezed
                                      into the column the control leaves behind. */}
                                  {field.description && <p className="ss-desc">{field.description}</p>}
                                  {field.conditions.length > 0 && (
                                    <span className="ss-note">
                                      {field.hidden ? 'مخفي حاليًا — يظهر عندما: ' : 'يظهر لأن: '}
                                      {describeConditions(field.conditions, targets)}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
          </div>
          </section>
        </>
      ) : (
        <button
          type="button"
          className="ss-fab"
          style={theme}
          ref={fabRef}
          onClick={openPanel}
          title="إعدادات الثيم"
          aria-label="فتح لوحة إعدادات الثيم"
        >
          <span className="ss-fab-mark" aria-hidden="true">
            {/* A gear reads as "settings" on its own; the old three bars read as
                a menu and competed with the storefront's own bottom-bar icons. */}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
              strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </span>
        </button>
      )}
    </>,
    document.body
  );
}

export default SettingsStudio;
