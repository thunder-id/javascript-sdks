// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * The panel's stylesheet. It lives inside the panel's shadow root, so nothing here reaches the app
 * and nothing in the app reaches the panel.
 */
const STYLES = `
:host{all:initial}
*{box-sizing:border-box;margin:0}
.root{--bg:#0f0f11;--ink:#f4f4f5;--muted:#a0a0a8;--line:#2a2a2e;--edge:#7c7c86;--link:#8aa4ff;--soft:#1a1a1d;--ok:#5fd39a;--bad:#ff8a80;
  color:var(--ink);font:400 14px/20px Inter,system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased}
.mono{font-family:'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
.muted{color:var(--muted)}
:focus-visible{outline:2px solid var(--link);outline-offset:2px}
.bubble{position:fixed;bottom:12px;z-index:2147483000;width:56px;height:56px;padding:0;border:0;border-radius:999px;background:none;cursor:pointer}
.bubble[data-position="bottom-right"]{right:20px}
.bubble[data-position="bottom-left"]{left:20px}
.bubble svg{display:block;width:56px;height:56px}
.bubble .dot{position:absolute;top:0;right:0;width:14px;height:14px;border:2px solid #fff;border-radius:999px;background:var(--ok)}
.bubble .dot[data-pending="true"]{background:#f5b83d}
.panel{position:fixed;left:0;right:0;bottom:0;z-index:2147483000;max-height:88vh;overflow:auto;padding:0 24px 20px;border-top:1px solid #3a3a40;background:var(--bg)}
.head{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;min-height:52px;padding:8px 0;border-bottom:1px solid var(--line)}
.head svg{flex:none;width:28px;height:28px}
.head h2{font-size:14px;line-height:20px;font-weight:600}
.head .note{font-size:13px}
.head .close{margin-left:auto}
.body{display:flex;flex-wrap:wrap;gap:20px 32px;padding-top:16px}
.tabs{flex:0 0 172px;display:flex;flex-direction:column;gap:2px}
.tab{display:flex;align-items:center;width:100%;min-height:36px;padding:0 12px;border:0;border-radius:6px;background:none;color:var(--muted);font:500 14px/20px system-ui;font-family:inherit;text-align:left;cursor:pointer}
.tab:hover{color:var(--ink)}
.tab[aria-current="true"]{background:var(--soft);color:var(--ink);font-weight:600}
.main{flex:3 1 440px;min-width:0;min-height:340px;display:flex;flex-direction:column;gap:16px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px 20px}
.group{grid-column:1/-1;padding-top:4px;font-size:12px;line-height:16px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.field{display:flex;flex-direction:column;gap:6px;min-width:0}
.field .label{display:flex;justify-content:space-between;align-items:baseline;gap:12px;white-space:nowrap}
.field label,.toggle .name{font-size:13px;line-height:18px;font-weight:600}
.field .label .key{min-width:0;color:var(--muted);overflow:hidden;text-overflow:ellipsis}
.changed{color:var(--link)}
input[type="text"],input[type="url"],select,textarea{width:100%;height:36px;padding:0 10px;border:1px solid var(--edge);border-radius:8px;background:var(--bg);color:var(--ink);font:400 13px/20px system-ui;font-family:inherit}
input::placeholder{color:var(--muted)}
input:disabled,select:disabled{opacity:.6;cursor:not-allowed}
input[type="text"].mono,input[type="url"].mono,textarea.mono{font-family:'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
textarea{flex:1;min-height:220px;height:auto;padding:10px 12px;resize:vertical}
input[aria-invalid="true"],textarea[aria-invalid="true"]{border-color:var(--bad)}
input[type="color"]{flex:none;width:48px;height:36px;padding:2px;border:1px solid var(--edge);border-radius:8px;background:var(--bg);cursor:pointer}
input[type="range"]{flex:1;min-width:0;accent-color:var(--link)}
input[type="checkbox"]{flex:none;width:16px;height:16px;margin:1px 0 0;accent-color:var(--link)}
.inline{display:flex;align-items:center;gap:10px;min-height:36px}
.toggle{display:flex;align-items:flex-start;gap:10px;font-size:13px;line-height:18px;cursor:pointer}
.toggle .text{display:flex;flex-direction:column;min-width:0}
.toggle .key{color:var(--muted);overflow-wrap:anywhere}
.note{color:var(--muted);font-size:13px;line-height:20px;max-width:46em}
.error{color:var(--bad);font-size:13px;line-height:20px}
.stack{display:flex;flex-direction:column;gap:4px;min-width:0}
.stack .error:empty{display:none}
.actions{margin-top:auto;display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding-top:4px}
.btn{display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 14px;border:1px solid var(--ink);border-radius:8px;background:var(--ink);color:var(--bg);font:600 13px/20px system-ui;font-family:inherit;cursor:pointer;white-space:nowrap}
.btn[disabled]{opacity:.45;cursor:default}
.btn.secondary{border-color:var(--edge);background:none;color:var(--ink)}
.btn.icon{width:36px;height:36px;padding:0;border-color:transparent}
.side{flex:2 1 320px;min-width:0;display:flex;flex-direction:column;gap:8px}
.side .top{display:flex;align-items:center;justify-content:space-between;gap:12px}
.side h3{font-size:12px;line-height:16px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
pre{flex:1;min-height:120px;padding:14px 16px;border-radius:8px;background:var(--soft);color:var(--ink);overflow:auto;white-space:pre;line-height:19px}
@media (prefers-reduced-motion:no-preference){.bubble{transition:transform .12s}.bubble:hover{transform:scale(1.06)}}
`;

export default STYLES;
