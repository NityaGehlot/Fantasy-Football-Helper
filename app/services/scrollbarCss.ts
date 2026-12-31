// app/services/scrollbarCss.ts
// Stylesheet for panes that always show their own thin scrollbar (see components/visibleScrollbar).

export function scrollbarCss(thumb: string, thumbHover: string, track: string): string {
  const sel = '[data-scrollbar="visible"]';
  return [
    `${sel}{scrollbar-width:thin;scrollbar-color:${thumb} ${track};}`,
    `${sel}::-webkit-scrollbar{width:10px;height:10px;}`,
    `${sel}::-webkit-scrollbar-track{background:${track};}`,
    `${sel}::-webkit-scrollbar-thumb{background:${thumb};border-radius:8px;border:2px solid ${track};}`,
    `${sel}::-webkit-scrollbar-thumb:hover{background:${thumbHover};}`,
  ].join('\n');
}
