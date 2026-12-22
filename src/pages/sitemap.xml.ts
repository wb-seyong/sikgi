import type { APIRoute } from 'astro';
import { genres } from '../lib/data.ts';
import { link } from '../lib/link.ts';

export const GET: APIRoute = ({ site }) => {
  const paths = ['', 'about/', 'privacy/', 'terms/', ...genres.map((g) => `genre/${g.slug}/`), ...genres.flatMap((g) => g.channels.map((c) => `channel/${c.slug}/`))];
  const urls = paths.map((p) => `<url><loc>${new URL(link(p), site).href}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml' },
  });
};
