// 빈 그릇과 카드 그림. 글꼴 파일을 직접 읽어 서버에 글꼴이 없어도 같게 나온다. 빌드에서만 쓴다
import { Resvg } from '@resvg/resvg-js';
import { KINDS, OVER, bigText, compareText, kindOf, mealDash } from './meal.ts';

/** 다 먹은 그릇. 236×236 */
export const emptyBowl = (min: number) => `<circle cx="122" cy="125" r="111" fill="#e39a12"/><circle cx="118" cy="118" r="113" fill="#ffffff"/><circle cx="118" cy="118" r="100" fill="none" stroke="#f6dcae" stroke-width="16"/><circle data-meal-dash="" cx="118" cy="118" r="100" fill="none" stroke="#d42a17" stroke-width="16" stroke-dasharray="${mealDash(min)}" transform="rotate(-90 118 118)"/><circle cx="118" cy="118" r="90" fill="#fbeccd"/><path d="M66 160c20 24 60 34 96 10" fill="none" stroke="#ffb02e" stroke-width="13" stroke-linecap="round"/><path d="M96 193c10 4 24 5 36 1" fill="none" stroke="#ffb02e" stroke-width="6" stroke-linecap="round"/><g fill="#ffffff" stroke="#e0c08c" stroke-width="1.5"><ellipse cx="62" cy="92" rx="8" ry="4" transform="rotate(24 62 92)"/><ellipse cx="172" cy="78" rx="8" ry="4" transform="rotate(-30 172 78)"/><ellipse cx="180" cy="142" rx="8" ry="4" transform="rotate(60 180 142)"/></g><ellipse cx="92" cy="54" rx="6" ry="5" fill="#e4f0b4" stroke="#5c9a2f" stroke-width="3"/>`;

const TITLE = 'src/assets/DoHyeon-Regular.ttf';
const BODY = 'src/assets/IBMPlexSansKR-Medium.ttf';
export const png = (svg: string, fontFiles = [TITLE]) =>
  new Response(new Uint8Array(new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Do Hyeon' } }).render().asPng()),
    { headers: { 'Content-Type': 'image/png' } });

// 후루룩, 뚝딱, 냠냠, 느긋한
const COLORS = [['#d42a17', '#ffffff'], ['#ffc43d', '#2e1709'], ['#fff0c2', '#2e1709'], ['#2e1709', '#ffffff']];

const numbered = (min: number) => {
  const [big, unit] = bigText(min);
  // "분 넘게"는 넓어서 노른자 자국에 닿지 않게 줄이고 올린다
  const [y, size, unitY, unitSize] = min === OVER ? [122, 74, 148, 21] : [134, 84, 165, 24];
  return `${emptyBowl(min)}<g fill="#2e1709" text-anchor="middle"><text x="118" y="${y}" font-size="${size}">${big}</text><text x="118" y="${unitY}" font-size="${unitSize}">${unit}</text></g>`;
};

/** 링크를 보냈을 때 보이는 가로 그림 1200×630 */
export function wideCard(min: number) {
  const kind = kindOf(min);
  const [bg, ink] = COLORS[KINDS.indexOf(kind)];
  return png(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="Do Hyeon"><rect width="1200" height="630" fill="${bg}"/>
<g fill="${ink}"><text x="80" y="250" font-size="104">${kind.name}</text><text x="80" y="360" font-size="72">너는 몇 분?</text><text x="80" y="545" font-size="48">식기전에</text></g>
<g transform="translate(640 57) scale(2.18)">${numbered(min)}</g></svg>`);
}

/** 저장하는 세로 카드 1080×1350 */
export function tallCard(min: number) {
  const kind = kindOf(min);
  const [bg, ink] = COLORS[KINDS.indexOf(kind)];
  const [a, b] = compareText(kind);
  return png(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" font-family="Do Hyeon"><rect width="1080" height="1350" fill="${bg}"/>
<g fill="${ink}"><text x="540" y="170" font-size="104" text-anchor="middle">${kind.name}</text>
<g font-family="IBM Plex Sans KR" font-weight="500" font-size="48" text-anchor="middle"><text x="540" y="1002">${a}</text><text x="540" y="1069">${b}</text></g>
<text x="72" y="1272" font-size="76">너는 몇 분?</text><text x="1008" y="1272" font-size="52" text-anchor="end">식기전에</text></g>
<g transform="translate(200 230) scale(2.881)">${numbered(min)}</g></svg>`, [TITLE, BODY]);
}
