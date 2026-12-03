---
name: widgets
description: How to write a Telegram widget for telegram_send_widget — size budget, bubble layout, theme colours, what the sandbox refuses, and a tap-to-expand skeleton (e.g. monthly expenses by category). Read before every telegram_send_widget call.
license: MIT
compatibility: Requires the telegram_send_widget tool.
---

# Skill: widgets

Reference skill. A widget is one self-contained HTML document that runs
inside a Telegram message, in a private chat only. Send it with
`mcp__tars__telegram_send_widget`.

## Budget

- 32768 bytes of HTML, **4096 bytes after zlib**. Aim for ~3800.
- The data is what fills the budget. Put it in one compact JS array
  (`[["Obed",112000],…]`), not repeated HTML. Build the DOM in a loop.
- Round or group when needed: one month of items fits; a whole year does not.
- Short class and variable names, no comments, no indentation.
- If the tool answers "widget too big", cut data or code and send again.

## The bubble

- 200–600 px wide (design for 320), height follows the content, max 600 px.
- Nothing scrolls: no `overflow:auto`. Keep long lists collapsed and
  open one group at a time.
- Use `%`, flex, grid. Never `vh`.
- Set `user-select:text` where the user may want to copy a number.

## Colours and fonts

Use the theme variables so it looks right in light and dark mode:
`--tg-theme-bg-color`, `--tg-theme-text-color`, `--tg-theme-hint-color`,
`--tg-theme-link-color`, `--tg-theme-button-color`,
`--tg-theme-button-text-color`, `--tg-theme-secondary-bg-color`,
`--tg-theme-accent-text-color`, `--tg-theme-destructive-text-color`,
`--tg-theme-section-separator-color`.
Font: `font-family:system-ui,sans-serif` only (no named fonts, no `@font-face`).

## What the sandbox refuses

- Network of any kind (`fetch`, XHR, WebSocket), external scripts, `<link>`, `<iframe>`.
- Forms and inputs (`input`, `select`, `textarea`, `button` inside `form`). Use `div`s with `onclick`.
- Images other than inline `data:` PNG/JPEG/GIF/WebP. Prefer inline SVG.
- SVG `clipPath`, `mask`, `pattern`, `marker`, filters, SMIL animation.
- CSS: `position:sticky`, `overflow:auto|scroll`, `color-mix()`, `oklch()`,
  `:has()`, nesting, `@container`, `text-shadow`, 3D transforms.
- Canvas `getImageData`, `toDataURL`; WebGL.
- `alert`, `confirm`, `prompt`, keyboard and touch events (use `onclick` / pointer events).

## Skeleton: totals + tap-to-expand categories

A donut of categories, then rows; tapping a row opens its items.
Swap the data, keep the shape.

```html
<!doctype html><meta charset=utf-8><style>
body{margin:0;padding:12px;font:14px system-ui,sans-serif;background:var(--tg-theme-bg-color);color:var(--tg-theme-text-color)}
.h{font-size:12px;color:var(--tg-theme-hint-color)}.t{font-size:22px;font-weight:700}
.r{display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid var(--tg-theme-section-separator-color);cursor:pointer}
.d{display:none;font-size:12px;color:var(--tg-theme-hint-color);padding:0 0 6px 16px}.o .d{display:block}
i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px}
svg{display:block;margin:8px auto}
</style><div class=h>Noyabr</div><div class=t id=T></div><svg id=S width=140 height=140 viewBox="0 0 42 42"></svg><div id=L></div><script>
const D=[["Qarz",["3.11 Dilshod",900000],["5.11 Sardor",300000]],["Obed",["4.11",50000],["5.11",62000]]];
const C=["#3b82f6","#10b981","#f59e0b","#ef4444","#8b5cf6","#06b6d4","#ec4899","#84cc16"];
const f=n=>n.toLocaleString("ru-RU"),s=g=>g.slice(1).reduce((a,x)=>a+x[1],0);
const tot=D.reduce((a,g)=>a+s(g),0);T.textContent=f(tot)+" so'm";
let o=25,svg="";D.forEach((g,k)=>{const p=s(g)/tot*100;svg+=`<circle r=15.9 cx=21 cy=21 fill=none stroke=${C[k%8]} stroke-width=6 stroke-dasharray="${p} ${100-p}" stroke-dashoffset=${o} />`;o-=p});S.innerHTML=svg;
D.forEach((g,k)=>{const e=document.createElement("div");e.innerHTML=`<div class=r><span><i style=background:${C[k%8]}></i>${g[0]}</span><b>${f(s(g))}</b></div><div class=d>${g.slice(1).map(x=>x[0]+" — "+f(x[1])).join("<br>")}</div>`;e.onclick=()=>e.classList.toggle("o");L.append(e)});
</script>
```

## Caption

Always pass a caption that states the key numbers in plain text
(e.g. "Noyabr: jami 9 377 500, eng kattasi — qarz qaytarish 2 265 000").
Apps that can't show widgets show only the caption.
