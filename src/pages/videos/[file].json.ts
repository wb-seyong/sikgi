import type { APIRoute } from 'astro';
import { genres } from '../../lib/data.ts';
import { SLOTS } from '../../lib/rules.ts';

export const getStaticPaths = () =>
  genres.flatMap((g) => SLOTS.map((s) => ({ params: { file: `${g.slug}-${s.time}` }, props: { videos: g.videos[s.time] } })));

export const GET: APIRoute = ({ props }) => Response.json(props.videos);
