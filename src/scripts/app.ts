import type { ClientData } from '../lib/data.ts';
import { endsText, lengthText, pickVideo, shuffle } from '../lib/pick.ts';
import { DAY, KEEP_DAYS, SLOTS, STALE_HOURS, type Time, type Video } from '../lib/rules.ts';
import { Saved, readLast, readLater, type Later } from '../lib/saved.ts';
import { Seen } from '../lib/seen.ts';
import { CHOOSING, EXPIRED, TEXT, listText, oldAnswersText, staleText } from '../lib/text.ts';
import { Player } from './player.ts';

/** 브라우저 기록 한 칸. 주소는 그대로 두고 이 값만 바꾼다. want는 공유받은 영상 ID */
type View =
  | { screen: 'pick' }
  | { screen: 'result' | 'done'; time: Time; mood: string; channel?: string; genre?: string; video?: Video; fromPick?: boolean; want?: string };
type Choice = Exclude<View, { screen: 'pick' }>;

const data = JSON.parse(document.getElementById('data')!.textContent!) as ClientData;
const app = document.getElementById('app')!;
const base = app.dataset.base!;
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => app.querySelector<T>(sel)!;
const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...app.querySelectorAll<T>(sel)];

const seen = new Seen();
const later = new Saved('sikgi:later', readLater);
const last = new Saved('sikgi:last', readLast);
const lists = new Map<string, Video[]>();
const listedAt = data.collectedAt ? Date.parse(data.collectedAt) : 0;
const checkedAt = data.checkedAt ? Date.parse(data.checkedAt) : 0;
const isStale = (at: number) => Date.now() - at > STALE_HOURS * 3_600_000;
let expired = Date.now() - listedAt >= KEEP_DAYS * DAY; // 받은 목록이 비어 있어도 참이 된다
const pageTitle = document.title;

let view: View = { screen: 'pick' };
let time: Time = 20;
let turn = 0; // 화면이 바뀔 때마다 올려, 늦게 온 응답이 새 화면을 덮지 않게 한다
let fails = 0;
let failTimer = 0;

const player = new Player($('[data-player]'), { error: onPlayerError, play: onPlay });

const genreOf = (slug: string) => data.genres.find((g) => g.slug === slug);
const slotOf = (t: Time) => SLOTS.find((s) => s.time === t)!;
const moodName = (mood: string) => (mood === 'any' ? '아무거나' : genreOf(mood)!.name);
const openGenres = (t: Time) => (expired ? [] : data.genres.filter((g) => !g.closed[t]).map((g) => g.slug));
const isOpen = (t: Time, mood: string) => (mood === 'any' ? openGenres(t).length > 0 : openGenres(t).includes(mood));
const whyClosed = (t: Time, mood: string) => (expired || isOpen(t, mood) ? '' : (genreOf(mood)?.closed[t] ?? '영상이 적어요'));

// ── 그리기 ──────────────────────────────

function say(text: string, retry = false) {
  $('[data-message]').textContent = text;
  const b = $('[data-act="retry"]');
  b.textContent = retry ? '다시 시도' : '';
  b.hidden = !retry;
}

/** 첫 HTML에서 비워 둔 문구를 보여주기 직전에 채운다 */
function fill(root: HTMLElement) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-text]')) el.textContent = TEXT[el.dataset.text!];
}

/** 담아둔 영상과 지난번처럼. 처음 온 사람에게는 아무것도 보이지 않는다 */
function drawBack() {
  const saved = expired ? null : later.get();
  const before = last.get();
  const again = before && isOpen(before.time, before.mood) ? before : null;
  const box = $('[data-back]');
  box.hidden = !saved && !again;
  $('#pick').classList.toggle('returning', !box.hidden);
  $('[data-act="open-later"]').hidden = !saved;
  $('[data-act="open-last"]').hidden = !again;
  if (box.hidden) return;
  fill(box);
  $('[data-later-length]').textContent = saved ? `${lengthText(saved.sec)} 보기` : '';
  $('[data-last-name]').textContent = again ? `${slotOf(again.time).short}, ${moodName(again.mood)}` : '';
}

function drawLater(note = '') {
  const id = view.screen === 'result' ? view.video?.id : undefined;
  const b = $<HTMLButtonElement>('[data-act="later"]');
  b.disabled = !id;
  b.textContent = id && later.get()?.id === id ? '담아둠' : '이따 볼래요';
  $('[data-later-note]').textContent = note;
}

function drawControls() {
  const slot = slotOf(time);
  const len = 2 * Math.PI * 100;
  $('[data-dash]').setAttribute('stroke-dasharray', `${(len * time) / 40} ${len + 1}`);
  $('[data-big]').textContent = String(time);
  $('[data-unit]').textContent = slot.label.replace(/^\d+/, '');
  if (expired) $('[data-expired]').textContent = EXPIRED;
  else for (const el of $$('[data-list]')) el.textContent = (isStale(listedAt) ? staleText : listText)(listedAt);
  // 영상 목록과는 따로 본다
  for (const el of $$('[data-old-answers]')) {
    el.hidden = !isStale(checkedAt);
    el.textContent = el.hidden ? '' : oldAnswersText(data.weekLabel);
  }

  const mood = view.screen === 'pick' ? null : view.mood;
  for (const b of $$<HTMLButtonElement>('[data-time]')) {
    const t = Number(b.dataset.time) as Time;
    b.setAttribute('aria-pressed', String(t === time));
    // 영상 화면에서는 지금 기분으로 고를 수 없는 시간을 막는다
    const why = mood ? whyClosed(t, mood) : '';
    b.disabled = why !== '';
    b.querySelector('[data-why]')!.textContent = why;
  }
  for (const b of $$<HTMLButtonElement>('[data-mood]')) {
    const m = b.dataset.mood!;
    b.disabled = !isOpen(time, m);
    b.querySelector('[data-why]')!.textContent = whyClosed(time, m);
    if (mood) b.setAttribute('aria-pressed', String(m === mood));
    else b.removeAttribute('aria-pressed');
  }
}

function drawVideo(v: Choice) {
  $('[data-share-note]').textContent = '';
  drawLater();
  const { video, genre } = v;
  $('[data-wait]').hidden = false;
  $('[data-wait]').textContent = CHOOSING;
  for (const sel of ['[data-video]', '[data-source]', '.open']) $(sel).style.visibility = video ? '' : 'hidden';
  $<HTMLButtonElement>('[data-act="next"]').disabled = !video;
  if (!video || !genre) return;
  const g = genreOf(genre)!;
  const c = data.channels[video.channel];
  $('[data-title]').textContent = video.title;
  const channel = $<HTMLAnchorElement>('[data-channel]');
  channel.textContent = c.name;
  channel.href = `${base}channel/${c.slug}/`;
  $('[data-bar]').style.width = `${Math.min(100, (video.sec / (v.time * 60)) * 100)}%`;
  $('[data-length]').textContent = `영상 ${lengthText(video.sec)}`;
  $('[data-ends]').textContent = endsText(video.sec, v.time);
  $<HTMLAnchorElement>('[data-open]').href = `https://www.youtube.com/watch?v=${video.id}`;
  $('[data-ai]').textContent = `AI ${g.aiTotal}곳 중 ${c.ai}곳이 추천한 채널이에요`;
  $('[data-question]').textContent =
    `"${g.question}"라고 물었을 때 최근 4주 동안 나온 답이에요. ${data.weekLabel} 측정, 품질 순위는 아니에요. ${g.lengths}`;
  $<HTMLAnchorElement>('[data-genrank]').href = g.genrankUrl;
}

const otherTime = (v: Choice): Time | undefined => {
  const open = SLOTS.map((s) => s.time).filter((t) => t !== v.time && isOpen(t, v.mood));
  return open.sort((a, b) => Math.abs(a - v.time) - Math.abs(b - v.time) || b - a)[0];
};

function draw(next: View, focus = true) {
  if (swapBox.open) swapBox.close(); // 뒤에서 영상이 바뀌면 물어본 내용이 맞지 않는다
  const changed = view.screen !== next.screen;
  view = next;
  clearTimeout(failTimer);
  if (next.screen !== 'pick') time = next.time;
  for (const s of ['pick', 'result', 'done']) document.getElementById(s)!.hidden = s !== next.screen;
  document.getElementById('where')!.hidden = next.screen !== 'pick';
  const today = document.getElementById('today'); // 고를 영상이 없던 날에는 첫 HTML에 없다
  if (today) today.hidden = next.screen !== 'pick' || expired;
  document.body.dataset.screen = next.screen;
  drawControls();
  if (next.screen !== 'result') player.close();
  if (next.screen === 'pick') drawBack();
  document.title = pageTitle;
  if (next.screen === 'result') {
    const where = next.channel ? data.channels[next.channel].name : moodName(next.mood);
    $('[data-now]').textContent = `${slotOf(next.time).label}, ${where}`;
    if (next.video) document.title = `${next.video.title} | 식기전에`;
    drawVideo(next);
  }
  if (next.screen === 'done') {
    fill($('#done'));
    const label = `${slotOf(next.time).label}짜리는`;
    $('[data-done]').textContent = next.channel ? `${data.channels[next.channel].name} ${label}` : label;
    const other = otherTime(next);
    const b = $('[data-act="other-time"]');
    b.hidden = !other;
    if (other) b.textContent = `${slotOf(other).label}짜리로 볼게요`;
  }
  if (changed && focus) {
    scrollTo(0, 0);
    $(`#${next.screen} [tabindex="-1"]`).focus({ preventScroll: true });
  }
}

// ── 고르기 ──────────────────────────────

async function load(genre: string, t: Time): Promise<Video[]> {
  const name = `${genre}-${t}`;
  const have = lists.get(name);
  if (have) return have;
  const res = await fetch(`${base}videos/${name}.json`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = (await res.json()) as Video[];
  lists.set(name, list);
  return list;
}

function save(next: View, how: 'push' | 'replace') {
  if (how === 'push') history.pushState(next, '', base);
  else history.replaceState(next, '', base);
}

type Condition = Pick<Choice, 'time' | 'mood' | 'channel' | 'fromPick' | 'want'>;

/** 조건에 맞는 영상을 하나 골라 보여준다 */
async function choose(c: Condition, how: 'push' | 'replace') {
  const my = ++turn;
  const { time: t, mood, channel, fromPick, want } = c;
  const now: Choice = { screen: 'result', time: t, mood, channel, fromPick, want };
  save(now, how);
  player.close();
  draw(now);
  try {
    // "아무거나"는 장르를 먼저 뽑고 그 파일만 받는다. 다 본 장르면 다음 장르로 넘어간다
    for (const genre of mood === 'any' ? shuffle(openGenres(t)) : [mood]) {
      const all = await load(genre, t);
      if (my !== turn) return;
      if (!all.length) {
        // 열린 칸의 목록은 비어 있을 수 없다. 보관 기한이 되어 서버가 지운 것이다
        expired = true;
        save({ screen: 'pick' }, 'replace');
        return draw({ screen: 'pick' });
      }
      const list = channel ? all.filter((v) => v.channel === channel) : all;
      const video = (want && list.find((v) => v.id === want)) || pickVideo(list, seen.all, (id) => data.channels[id].ai, genreOf(genre)!.aiTotal);
      if (!video) continue;
      if (want && video.id !== want) {
        const saved = later.get();
        const mine = saved?.id === want && saved.time === t && saved.genre === genre;
        if (mine) later.set(null);
        say(`${mine ? '담아둔' : '보내준'} 영상이 지금 목록에 없어서, 같은 조건으로 다른 영상을 골랐어요.`);
      }
      seen.add(video.id);
      const next: Choice = { ...now, want: undefined, genre, video };
      save(next, 'replace');
      draw(next);
      return void play(video.id, my);
    }
    const done: Choice = { ...now, screen: 'done' };
    save(done, 'replace');
    draw(done);
  } catch {
    if (my !== turn) return;
    $('[data-wait]').textContent = '영상을 고르지 못했어요';
    say('영상 목록을 받지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.', true);
  }
}

async function play(id: string, my: number) {
  try {
    await player.show(id);
    if (my === turn) $('[data-wait]').hidden = true;
  } catch {
    if (my !== turn) return;
    $('[data-wait]').textContent = '플레이어를 불러오지 못했어요';
    say('유튜브 플레이어를 불러오지 못했어요. 다시 시도하거나 유튜브에서 열어주세요.', true);
  }
}

/** first는 이 영상을 처음 틀었을 때만 참이다. 보던 중에 담은 것은 이어서 봐도 남긴다 */
function onPlay(first: boolean) {
  fails = 0;
  say('');
  if (!first || view.screen !== 'result' || !view.video || later.get()?.id !== view.video.id) return;
  later.set(null);
  drawLater();
}

function onPlayerError() {
  if (view.screen !== 'result') return;
  const now = view;
  fails++;
  if (fails >= 3) {
    fails = 0;
    return say('영상 3개를 이어서 틀지 못해서 멈췄어요. 잠시 뒤에 "다른 거"를 눌러주세요.');
  }
  say('이 영상은 여기서 못 틀어요. 다른 걸로 바꿀게요.');
  failTimer = window.setTimeout(() => { say('다른 영상으로 바꿨어요.'); void choose(now, 'replace'); }, 2500);
}

/** 기록에 담긴 화면을 그대로 되살린다 */
function restore(v: View | null, focus: boolean) {
  turn++;
  fails = 0;
  say('');
  if (!v || v.screen === 'pick' || !isOpen(v.time, v.mood) || (v.channel && !data.channels[v.channel])) return draw({ screen: 'pick' }, focus);
  if (v.screen === 'result') {
    // 새 데이터에서 빠진 채널이거나, 다 고르기 전에 나갔던 화면이면 다시 고른다
    if (!v.video || !data.channels[v.video.channel]) return void choose(v, 'replace');
    draw(v, focus);
    return void play(v.video.id, turn);
  }
  draw(v, focus);
}

// ── 이따 볼래요 ──────────────────────────

let asked: Later | null = null; // 확인창에서 새로 담을지 묻고 있는 영상

function keepLater(v: Later) {
  const stored = later.set(v);
  drawLater(stored ? '담아뒀어요. 다음에 오면 첫 화면에 있어요.' : '담아뒀어요. 이 브라우저는 저장이 막혀 있어서, 창을 닫으면 없어져요.');
}

function toggleLater() {
  if (view.screen !== 'result' || !view.video || !view.genre) return;
  const { video, genre, time: t, channel } = view;
  const saved = later.get();
  if (saved?.id === video.id) {
    later.set(null);
    return drawLater('담아둔 영상에서 뺐어요.');
  }
  const name = data.channels[video.channel].name;
  const next: Later = { id: video.id, title: video.title, name, sec: video.sec, time: t, genre, channel, at: Date.now() };
  if (!saved) return keepLater(next);
  asked = next;
  fill(swapBox);
  for (const [which, v] of [['old', saved], ['new', next]] as const) {
    $(`[data-${which}-title]`).textContent = v.title;
    $(`[data-${which}-info]`).textContent = `${v.name}, ${lengthText(v.sec)}`;
  }
  swapBox.returnValue = '';
  player.pause();
  swapBox.showModal();
}

function openLater() {
  const v = later.get();
  if (!v) return drawBack(); // 화면을 켜 둔 사이 기한이 지났거나 다른 탭에서 뺐다
  if (!isOpen(v.time, v.genre)) {
    later.set(null);
    drawBack();
    $('[data-gone]').textContent = '담아둔 영상이 지금 목록에 없어요. 시간과 기분을 골라주세요.';
    return;
  }
  const channel = v.channel && data.channels[v.channel] ? v.channel : undefined;
  pickAgain({ time: v.time, mood: v.genre, channel, want: v.id, fromPick: true }, 'push');
}

/** 지금 영상을 여는 주소를 보낸다. "아무거나"로 골랐어도 실제 장르를 담는다 */
async function share() {
  if (view.screen !== 'result' || !view.video || !view.genre) return;
  const { video, genre, time: t } = view;
  const url = new URL(`${base}?${new URLSearchParams({ time: String(t), mood: genre, v: video.id })}`, location.origin).href;
  const note = (text: string) => {
    if (view.screen === 'result' && view.video?.id === video.id) $('[data-share-note]').textContent = text;
  };
  note('');
  const button = $<HTMLButtonElement>('[data-act="share"]');
  button.disabled = true; // 보내기 창이 떠 있는 동안 두 번 열리지 않게 한다
  try {
    if (navigator.share) {
      try {
        return await navigator.share({ title: '식기전에', text: `${video.title} (${lengthText(video.sec)})`, url });
      } catch (e) {
        if ((e as Error).name === 'AbortError') return; // 사용자가 취소했다
      }
    }
    await navigator.clipboard.writeText(url);
    note('주소를 복사했어요');
  } catch {
    note(`주소를 복사하지 못했어요. 이 주소를 직접 복사해 주세요: ${url}`);
  } finally { button.disabled = false; }
}

// ── 누르기 ──────────────────────────────

function pickAgain(c: Condition, how: 'push' | 'replace' = 'replace') {
  fails = 0;
  say('');
  void choose(c, how);
}

/** 시간이나 기분을 직접 고른 것. 다음에 왔을 때 지난번처럼으로 보여준다 */
function pickNew(c: Condition, how: 'push' | 'replace' = 'replace') {
  last.set({ time: c.time, mood: c.mood });
  pickAgain(c, how);
}

const actions: Record<string, () => void> = {
  next: () => { if (view.screen !== 'pick') pickAgain(view); },
  retry: () => {
    if (view.screen !== 'result') return;
    say('');
    if (view.video) { $('[data-wait]').textContent = CHOOSING; void play(view.video.id, ++turn); }
    else pickAgain(view);
  },
  repick: () => {
    // 고르기 화면에서 왔으면 뒤로 가기와 같게 한다
    if (view.screen !== 'pick' && view.fromPick) return history.back();
    save({ screen: 'pick' }, 'push');
    restore({ screen: 'pick' }, true);
  },
  'other-time': () => {
    if (view.screen !== 'done') return;
    const t = otherTime(view);
    if (t) pickNew({ time: t, mood: view.mood, fromPick: view.fromPick });
  },
  share: () => void share(),
  later: toggleLater,
  'open-later': openLater,
  'open-last': () => {
    const v = last.get();
    if (v && isOpen(v.time, v.mood)) pickAgain({ ...v, fromPick: true }, 'push');
    else drawBack();
  },
  clear: () => { fill(confirmBox); confirmBox.returnValue = ''; confirmBox.showModal(); },
};

const confirmBox = $<HTMLDialogElement>('#confirm-clear');
confirmBox.addEventListener('close', () => {
  if (confirmBox.returnValue !== 'clear' || view.screen === 'pick') return;
  seen.clear();
  pickAgain(view);
});

const swapBox = $<HTMLDialogElement>('#confirm-swap');
swapBox.addEventListener('click', (e) => { if (e.target === swapBox) swapBox.close(); }); // 창 밖을 눌렀다
swapBox.addEventListener('close', () => {
  const next = asked;
  asked = null;
  if (swapBox.returnValue === 'swap' && next) keepLater(next);
  player.resume();
});

app.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button');
  if (!b || b.disabled) return;
  if (b.dataset.act) return actions[b.dataset.act]();
  if (b.dataset.time) {
    const t = Number(b.dataset.time) as Time;
    if (view.screen === 'result') return pickNew({ time: t, mood: view.mood, fromPick: view.fromPick });
    time = t;
    drawControls();
  }
  if (b.dataset.mood) {
    if (view.screen === 'result') pickNew({ time, mood: b.dataset.mood, fromPick: view.fromPick });
    else pickNew({ time, mood: b.dataset.mood, fromPick: true }, 'push');
  }
});

addEventListener('popstate', (e) => restore(e.state as View | null, true));

// 장르·채널 페이지의 "골라주세요"로 들어온 경우
const query = new URLSearchParams(location.search);
const askedTime = SLOTS.find((s) => String(s.time) === query.get('time'))?.time;
const askedMood = query.get('mood') ?? '';
const want = query.get('v') || undefined;
if (askedTime && isOpen(askedTime, askedMood)) {
  const channel = Object.keys(data.channels).find((id) => data.channels[id].slug === query.get('channel'));
  (want ? pickAgain : pickNew)({ time: askedTime, mood: askedMood, channel, want });
} else {
  const saved = history.state as View | null;
  if (location.search) save({ screen: 'pick' }, 'replace');
  restore(saved?.screen ? saved : null, false);
  if (want) {
    if (askedTime) { time = askedTime; drawControls(); }
    $('[data-gone]').textContent = '보내준 영상이 지금 목록에 없어요. 시간과 기분을 골라주세요.';
  }
}
