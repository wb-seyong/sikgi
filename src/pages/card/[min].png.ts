// "카드 이미지 저장"이 받는 세로 카드
import type { APIRoute } from 'astro';
import { tallCard } from '../../lib/art.ts';
import { MINUTES, mealSlug } from '../../lib/meal.ts';

export const getStaticPaths = () => MINUTES.map((min) => ({ params: { min: mealSlug(min) }, props: { min } }));
export const GET: APIRoute = ({ props }) => tallCard(props.min as number);
