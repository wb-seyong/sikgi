// 매일 갱신 스크립트가 보관 기간을 확인할 때 쓰고, 배포한 뒤 언제 만든 것인지 볼 수 있다
import type { APIRoute } from 'astro';
import { checkedAt, collectedAt, week } from '../lib/data.ts';

export const GET: APIRoute = () => Response.json({ builtAt: new Date().toISOString(), week, collectedAt, checkedAt });
