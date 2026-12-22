// 공유 이미지 1200×630. 글꼴 파일을 직접 읽어 서버에 글꼴이 없어도 같게 나온다
import type { APIRoute } from 'astro';
import { Resvg } from '@resvg/resvg-js';
import { genres } from '../../lib/data.ts';

export const getStaticPaths = () => [
  { params: { name: 'default' }, props: { lines: ['밥 먹는 시간에', '딱 맞는 영상 하나'] } },
  ...genres.map((g) => ({ params: { name: `genre-${g.slug}` }, props: { lines: ['밥 먹으면서 볼', g.title] } })),
  ...genres.flatMap((g) => g.channels.map((c) => ({ params: { name: `channel-${c.slug}` }, props: { lines: [c.name, '밥 먹는 시간에 맞춰 하나'] } }))),
];

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/** 글자 폭 어림값. 한글은 넓고 나머지는 좁다. 오른쪽 그림과 겹치지 않게 크기를 맞춘다 */
const widthEm = (s: string) => [...s].reduce((w, c) => w + (/[가-힣]/.test(c) ? 0.88 : 0.55), 0);

export const GET: APIRoute = ({ props }) => {
  const lines = props.lines as string[];
  const size = Math.min(84, Math.floor(620 / Math.max(...lines.map(widthEm))));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
<rect width="1200" height="630" fill="#ffc43d"/>
<g transform="translate(940 315)"><circle cx="6" cy="8" r="200" fill="#e89a14"/><circle r="200" fill="#fff"/>
<circle r="176" fill="none" stroke="#f6dcae" stroke-width="28"/><circle r="176" fill="none" stroke="#d42a17" stroke-width="28" stroke-dasharray="553 1200" transform="rotate(-90)"/>
<circle r="100" fill="#ff9f1c"/><circle cx="-3" cy="-4" r="90" fill="#ffb02e"/></g>
<g font-family="Do Hyeon" fill="#2e1709"><text x="80" y="130" font-size="48">식기전에</text>
${lines.map((l, i) => `<text x="80" y="${330 + i * size * 1.25}" font-size="${size}">${escape(l)}</text>`).join('')}</g></svg>`;
  const png = new Resvg(svg, { font: { fontFiles: ['src/assets/DoHyeon-Regular.ttf'], loadSystemFonts: false, defaultFontFamily: 'Do Hyeon' } }).render().asPng();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
