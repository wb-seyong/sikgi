// 빌드한 화면을 실제 Chrome으로 확인한다. 먼저 npm run build
// 재생 실패처럼 만들기 어려운 상황은 유튜브 스크립트를 가짜로 바꿔서 본다
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { preview } from 'astro';
import { chromium, type BrowserContextOptions, type Page } from 'playwright-core';
import { inspect } from '../scripts/release.ts';
import type { Genrank, Genre } from '../src/lib/types.ts';

const PORT = 4329;
const URL_ = `http://localhost:${PORT}/sikgi/`;
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const PC = { viewport: { width: 1280, height: 800 } };
mkdirSync('screenshots', { recursive: true });

const FAKE_YT = `window.YT = { PlayerState: { PLAYING: 1, BUFFERING: 3 }, Player: class {
  constructor(el, o) { this.f = document.createElement('iframe'); this.f.title = 'fake'; el.replaceWith(this.f); window.shown = (window.shown || []).concat(o.videoId); window.vars = o.playerVars;
    window.fail = () => o.events.onError({ data: 150 }); window.playing = () => { this.s = 1; o.events.onStateChange({ data: 1 }); }; window.state = () => this.s;
    if (window.alwaysFail) setTimeout(window.fail, 20); }
  getPlayerState() { return this.s; } pauseVideo() { this.s = 2; } playVideo() { this.s = 1; }
  destroy() { this.f.remove(); }
} }; onYouTubeIframeAPIReady();`;

const server = await preview({ root: '.', server: { port: PORT }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome' });
const failed: string[] = [];
// 한꺼번에 다 열면 느려져서 시간 초과로 실패한다. 8개씩 연다
let free = 8;
const waiting: (() => void)[] = [];
const enterSlot = async () => { if (free > 0) free--; else await new Promise<void>((ok) => waiting.push(ok)); };
const leaveSlot = () => { const next = waiting.shift(); if (next) next(); else free++; };

async function check(name: string, run: (page: Page) => Promise<void>, opt: BrowserContextOptions & { real?: boolean; idle?: boolean } = {}) {
  const { real, idle, ...options } = { ...PHONE, ...opt };
  if (!idle) await enterSlot(); // 거의 기다리기만 하는 것은 자리를 차지하지 않는다
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(real ? 25_000 : 8_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (!real) await context.route('https://www.youtube.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_YT }));
  try {
    await run(page);
    assert.deepEqual(errors, []);
    console.log(`통과  ${name}`);
  } catch (e) {
    failed.push(name);
    console.log(`실패  ${name}\n      ${(e as Error).message.split('\n').slice(0, 6).join('\n      ')}`);
    await page.screenshot({ path: `screenshots/fail-${failed.length}.png` });
  } finally { await context.close(); if (!idle) leaveSlot(); }
}

const shot = (page: Page, name: string) => page.screenshot({ path: `screenshots/${name}.png` });
const mood = (page: Page, name: string) => page.locator('#pick').getByRole('button', { name, exact: true }).click();
/** 새로 들어온 상태로 연다. 같은 주소로 바로 옮기면 새로고침처럼 보던 화면이 살아난다 */
const enter = async (page: Page) => { await page.goto('about:blank'); await page.goto(URL_); };
const title = async (page: Page) => (await page.locator('[data-title]').textContent())!;
const picked = (page: Page) => page.locator('#result [data-act="next"]:enabled').waitFor();
const shown = (page: Page) => page.evaluate(() => (window as unknown as { shown: string[] }).shown);
const noOverflow = async (page: Page) =>
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '가로로 넘쳐요');
const seenIds = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('sikgi:seen') ?? '[]') as string[]);
const listIds = (page: Page, file: string) =>
  page.evaluate(async (f) => ((await (await fetch(`/sikgi/videos/${f}.json`)).json()) as { id: string }[]).map((v) => v.id), file);

try {
  await Promise.all([
    check('실제 유튜브로 영상이 올라오고 재생된다 (휴대폰)', async (p) => {
      const external: string[] = [];
      p.on('request', (r) => { if (!r.url().startsWith('http://localhost')) external.push(r.url()); });
      await p.goto(URL_, { waitUntil: 'networkidle' });
      await shot(p, '01-고르기-390');
      await noOverflow(p);
      assert.deepEqual(external, [], '고르기 화면에서 외부 요청이 있어요');
      await mood(p, '웃긴 거');
      const frame = p.frameLocator('.player iframe');
      const button = frame.locator('.ytp-large-play-button, .ytmCuedOverlayPlayButton, button[aria-label*="재생"], button[aria-label*="Play"]').first();
      await button.waitFor();
      await sleep(1500);
      assert.equal(await frame.locator('video').evaluate((v) => (v as HTMLVideoElement).paused).catch(() => true), true, '자동재생됐어요');
      await shot(p, '02-영상-390');
      await noOverflow(p);
      await button.click();
      await p.waitForTimeout(6000);
      const t = await frame.locator('video').evaluate((v) => (v as HTMLVideoElement).currentTime);
      console.log(`      재생 위치 ${t.toFixed(1)}초, 안내 "${await p.locator('[data-message]').textContent()}"`);
      assert.ok(t > 0, '재생되지 않아요');
    }, { real: true, deviceScaleFactor: 1 }), // 2배를 흉내 내면 Chrome이 다른 사이트 iframe을 반으로 그린다

    check('실제 유튜브 화면 (PC)', async (p) => {
      await p.goto(URL_, { waitUntil: 'networkidle' });
      await shot(p, '03-고르기-1280');
      await mood(p, '웃긴 거');
      await p.locator('.player iframe').waitFor();
      await sleep(3500);
      await shot(p, '04-영상-1280');
      await noOverflow(p);
    }, { real: true, ...PC, isMobile: false, hasTouch: false, deviceScaleFactor: 1 }),

    check('다른 거를 눌러도 안 겹치고, 뒤로·앞으로·새로고침이 자연스럽다', async (p) => {
      await p.goto(URL_);
      await mood(p, '먹방');
      await picked(p);
      for (let i = 0; i < 15; i++) { await p.locator('[data-act="next"]').click(); await picked(p); }
      const ids = await seenIds(p);
      assert.equal(ids.length, 16);
      assert.equal(new Set(ids).size, 16);
      assert.equal(p.url(), URL_);
      const last = await title(p);
      await p.reload();
      await picked(p);
      assert.equal(await title(p), last);
      await p.goBack();
      await p.locator('#pick').waitFor();
      assert.equal(await p.locator('iframe').count(), 0, '뒤로 갔는데 플레이어가 남았어요');
      await p.goForward();
      await picked(p);
      assert.equal(await title(p), last);
      await p.getByRole('button', { name: '다시 고르기' }).click();
      await p.locator('#pick').waitFor();
      const vars = await p.evaluate(() => (window as unknown as { vars: { autoplay: number } }).vars);
      assert.equal(vars.autoplay, 0);
    }),

    check('모자란 기분은 못 누르고 이유가 보인다', async (p) => {
      await p.goto(URL_);
      await p.locator('#pick [data-time="40"]').click();
      const off = p.locator('#pick .mood:disabled');
      assert.deepEqual(await off.locator('span').allTextContents(), ['먹방', '동물', 'IT']);
      for (const why of await off.locator('small').allTextContents()) assert.match(why, /적어요/);
      await shot(p, '05-고르기-40분-390');
      await noOverflow(p);
      await p.locator('#pick [data-time="20"]').click();
      assert.equal(await off.count(), 0);
    }),

    check('다 보면 안내하고, 취소하면 기록이 남고, 지우면 다시 나온다', async (p) => {
      await p.goto(URL_);
      const all = await listIds(p, 'funny-20');
      await p.evaluate((ids) => localStorage.setItem('sikgi:seen', JSON.stringify(ids)), all.slice(1));
      await p.reload();
      await mood(p, '웃긴 거');
      await picked(p);
      assert.deepEqual(await shown(p), [all[0]]);
      await p.locator('[data-act="next"]').click();
      await p.locator('#done').waitFor();
      await shot(p, '06-다-봤을-때-390');
      await noOverflow(p);
      assert.match((await p.locator('#done h2').first().textContent())!, /20분짜리는\s*다 보여드렸어요/);
      await p.locator('[data-act="clear"]').click();
      await shot(p, '07-기록-지우기-확인-390');
      await p.getByRole('button', { name: '그대로 두기' }).click();
      assert.equal((await seenIds(p)).length, all.length);
      await p.locator('[data-act="clear"]').click();
      await p.getByRole('button', { name: '기록 지우기' }).click();
      await picked(p);
      assert.equal((await seenIds(p)).length, 1);
    }),

    check('다 봤을 때 다른 시간으로 이어진다', async (p) => {
      await p.goto(URL_);
      await p.evaluate((ids) => localStorage.setItem('sikgi:seen', JSON.stringify(ids)), await listIds(p, 'funny-20'));
      await p.reload();
      await mood(p, '웃긴 거');
      await p.getByRole('button', { name: '30분짜리로 볼게요' }).click();
      await picked(p);
      assert.equal(await p.locator('[data-now]').textContent(), '30분, 웃긴 거');
    }),

    check('재생에 실패하면 다음으로 넘기고 3번이면 멈춘다', async (p) => {
      await p.addInitScript(() => { (window as unknown as { alwaysFail: boolean }).alwaysFail = true; });
      await p.goto(URL_);
      await mood(p, '여행');
      await p.getByText('이 영상은 여기서 못 틀어요. 다른 걸로 바꿀게요.').waitFor();
      await shot(p, '08-재생-실패-390');
      await p.getByText('영상 3개를 이어서').waitFor({ timeout: 12_000 });
      await shot(p, '09-재생-3번-실패-390');
      await sleep(3200);
      assert.equal((await shown(p)).length, 3);
      await p.locator('[data-act="next"]').click();
      await p.getByText('이 영상은 여기서 못 틀어요').waitFor();
    }),

    check('재생에 성공하면 실패 횟수를 다시 센다', async (p) => {
      type W = { fail: () => void; playing: () => void; shown: string[] };
      await p.goto(URL_);
      await mood(p, '여행');
      await picked(p);
      for (let i = 1; i <= 3; i++) {
        await p.waitForFunction((n) => (window as unknown as W).shown?.length === n, i);
        if (i === 3) await p.evaluate(() => (window as unknown as W).playing());
        await p.evaluate(() => (window as unknown as W).fail());
      }
      await p.waitForFunction(() => (window as unknown as W).shown.length === 4);
      // 실패 안내 중에 나가면 바뀌지 않는다
      await p.evaluate(() => (window as unknown as W).fail());
      await p.goBack();
      await sleep(3000);
      assert.equal((await shown(p)).length, 4);
      assert.ok(await p.locator('#pick').isVisible());
    }),

    check('데이터 파일을 못 받으면 안내하고 다시 시도할 수 있다', async (p) => {
      await p.route('**/videos/*.json', (r) => r.abort());
      await p.goto(URL_);
      await mood(p, 'IT');
      await p.getByText('영상 목록을 받지 못했어요').waitFor();
      await shot(p, '10-데이터-실패-390');
      await p.unroute('**/videos/*.json');
      await p.getByRole('button', { name: '다시 시도' }).click();
      await picked(p);
      assert.equal(await p.locator('[data-message]').textContent(), '');
    }),

    check('느린 응답은 기다리고, 그 사이 나가면 덮어쓰지 않는다', async (p) => {
      let release = () => {};
      const held = new Promise<void>((ok) => { release = ok; });
      await p.route('**/videos/*.json', async (r) => { await held; await r.continue(); });
      await p.goto(URL_);
      await mood(p, '동물');
      await p.getByText('고르는 중이에요').waitFor();
      assert.ok(await p.locator('#result [data-act="next"]').isDisabled());
      await shot(p, '11-고르는-중-390');
      await p.goBack();
      await p.locator('#pick').waitFor();
      const arrived = p.waitForResponse('**/videos/*.json');
      release();
      await (await arrived).finished();
      await sleep(500);
      assert.ok(await p.locator('#pick').isVisible());
      assert.equal((await seenIds(p)).length, 0);
    }),

    check('목록이 5초 넘게 걸리면 알리고, 받으면 사라진다', async (p) => {
      const waiting = p.locator('[data-wait]');
      await p.route('**/videos/*.json', async (r) => { await sleep(6000); await r.continue(); });
      await p.goto(URL_);
      const from = Date.now();
      await mood(p, '웃긴 거');
      assert.equal(await waiting.textContent(), '고르는 중이에요');
      await sleep(4000);
      assert.equal(await waiting.textContent(), '고르는 중이에요');
      await p.getByText('조금 오래 걸리고 있어요').waitFor();
      assert.ok(Date.now() - from >= 5000, '너무 일찍 나왔어요');
      await shot(p, '62-5초-안내-390');
      assert.equal(await p.locator('[data-message]').textContent(), '');
      await picked(p);
      await waiting.waitFor({ state: 'hidden' });
      await sleep(5500); // 받은 뒤에 늦게 뜨지 않는다
      assert.equal(await waiting.isVisible(), false);
      assert.notEqual(await waiting.textContent(), '조금 오래 걸리고 있어요');
    }, { idle: true }),

    check('플레이어가 5초 넘게 걸리면 알리고, 이미 나온 안내는 그대로 둔다', async (p) => {
      await p.route('https://www.youtube.com/**', async (r) => { await sleep(6000); await r.fulfill({ contentType: 'text/javascript', body: FAKE_YT }); });
      const waiting = p.locator('[data-wait]');
      const message = '보내준 영상이 지금 목록에 없어서, 같은 조건으로 다른 영상을 골랐어요.';
      await p.goto(`${URL_}?time=20&mood=travel&v=AAAAAAAAAAA`);
      await picked(p);
      assert.equal(await waiting.textContent(), '고르는 중이에요');
      await sleep(2500);
      await p.locator('[data-act="later"]').click(); // 기다리는 동안 다른 버튼을 눌러도 이어진다
      await p.getByText('조금 오래 걸리고 있어요').waitFor();
      assert.equal(await p.locator('[data-message]').textContent(), message);
      await p.locator('.player iframe').waitFor();
      assert.equal(await waiting.isVisible(), false);
      assert.equal(await p.locator('[data-message]').textContent(), message);
    }, { idle: true }),

    check('다른 거를 누르면 기다린 시간을 처음부터 다시 센다', async (p) => {
      await p.route('https://www.youtube.com/**', () => {}); // 응답이 없다
      const waiting = p.locator('[data-wait]');
      await p.goto(URL_);
      await mood(p, '웃긴 거');
      await picked(p);
      await p.getByText('조금 오래 걸리고 있어요').waitFor();
      await p.locator('[data-act="next"]').click();
      await picked(p);
      assert.equal(await waiting.textContent(), '고르는 중이에요');
      await sleep(4000);
      assert.equal(await waiting.textContent(), '고르는 중이에요');
      await p.getByText('조금 오래 걸리고 있어요').waitFor();
    }, { idle: true }),

    check('목록 응답이 없으면 15초 뒤 알리고 다시 시도할 수 있다', async (p) => {
      let silent = true;
      await p.route('**/videos/*.json', (r) => (silent ? undefined : r.continue()));
      const waiting = p.locator('[data-wait]');
      await p.goto(URL_);
      const from = Date.now();
      await mood(p, '웃긴 거');
      await p.getByText('조금 오래 걸리고 있어요').waitFor();
      const retry = p.getByRole('button', { name: '다시 시도' });
      assert.equal(await retry.isVisible(), false);
      await p.getByText('영상 목록을 받지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.').waitFor({ timeout: 14_000 });
      const took = Date.now() - from;
      assert.ok(took >= 15_000 && took < 18_000, `${took}ms 만에 나왔어요`);
      assert.equal(await waiting.textContent(), '영상을 고르지 못했어요');
      await retry.click();
      assert.equal(await waiting.textContent(), '고르는 중이에요');
      assert.equal(await retry.isVisible(), false);
      await p.getByText('조금 오래 걸리고 있어요').waitFor();
      silent = false;
      await p.locator('#result [data-act="repick"]').click();
      await mood(p, '웃긴 거');
      await picked(p);
    }, { idle: true }),

    check('바로 실패했거나 5초가 되기 전에 나가면 오래 걸린다는 안내가 뜨지 않는다', async (p) => {
      const waiting = p.locator('[data-wait]');
      await p.route('**/videos/funny-*.json', () => {});
      await p.route('**/videos/travel-*.json', (r) => r.abort());
      await p.goto(URL_);
      await mood(p, '웃긴 거');
      await sleep(2000);
      await p.goBack();
      await p.locator('#pick').waitFor();
      await sleep(4500);
      assert.equal(await waiting.textContent(), '고르는 중이에요');
      await mood(p, '여행');
      await p.getByText('영상을 고르지 못했어요').waitFor();
      await sleep(5500);
      assert.equal(await waiting.textContent(), '영상을 고르지 못했어요');
    }, { idle: true }),

    check('유튜브 스크립트를 못 받으면 안내한다', async (p) => {
      await p.context().unroute('https://www.youtube.com/**');
      await p.context().route('https://www.youtube.com/**', (r) => r.abort());
      await p.goto(URL_);
      await mood(p, '영화 리뷰');
      await p.getByText('유튜브 플레이어를 불러오지 못했어요').waitFor();
      await p.getByRole('button', { name: '다시 시도' }).waitFor();
      assert.match((await p.locator('[data-open]').getAttribute('href'))!, /youtube\.com\/watch\?v=[\w-]{11}$/);
      // 플레이어가 없어도 담고, 바꾸는 확인창을 열고 닫을 수 있다
      await p.locator('[data-act="later"]').click();
      const before = await title(p);
      await p.locator('[data-act="next"]').click();
      await p.waitForFunction((t) => document.querySelector('[data-title]')!.textContent !== t, before);
      await p.getByText('유튜브 플레이어를 불러오지 못했어요').waitFor();
      await p.locator('[data-act="later"]').click();
      await p.locator('#confirm-swap').getByRole('button', { name: '그대로 두기' }).click();
      await p.locator('#confirm-swap').waitFor({ state: 'hidden' });
    }),

    check('저장이 막혀도 그 방문 동안 안 겹친다', async (p) => {
      await p.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('막힘', 'SecurityError'); } }));
      await p.goto(URL_);
      await mood(p, '재테크');
      await picked(p);
      for (let i = 0; i < 10; i++) { await p.locator('[data-act="next"]').click(); await picked(p); }
      const ids = await shown(p);
      assert.equal(ids.length, 11);
      assert.equal(new Set(ids).size, 11);
    }),

    check('키보드만으로 고르고, 바꾸고, 돌아간다', async (p) => {
      const focused = () => p.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
      const tabTo = async (text: string) => {
        for (let i = 0; i < 40; i++) { if ((await focused()) === text) return; await p.keyboard.press('Tab'); }
        throw new Error(`${text}에 초점이 가지 않아요`);
      };
      await p.goto(URL_);
      await tabTo('30분');
      await p.keyboard.press('Space');
      assert.equal(await p.locator('#pick [data-time="30"]').getAttribute('aria-pressed'), 'true');
      await tabTo('영화 리뷰');
      await shot(p, '12-키보드-초점-1280');
      await p.keyboard.press('Enter');
      await picked(p);
      assert.equal(await focused(), '30분, 영화 리뷰');
      const before = await title(p);
      await tabTo('다른 거');
      await p.keyboard.press('Enter');
      await p.waitForFunction((t) => document.querySelector('[data-title]')!.textContent !== t, before);
      await picked(p);
      await p.keyboard.press('Alt+ArrowLeft');
      if (await p.locator('#result').isVisible()) await p.goBack();
      await p.locator('#pick').waitFor();
      assert.equal(await focused(), '몇 분 동안 드세요?');
    }, { ...PC, isMobile: false, hasTouch: false }),

    check('PC 영상 화면에서 시간과 기분을 바꾼다', async (p) => {
      await p.goto(URL_);
      await mood(p, 'IT');
      await picked(p);
      const bar = p.locator('.bar-controls');
      assert.ok(await bar.locator('[data-time="40"]').isDisabled());
      await bar.locator('[data-time="10"]').click();
      await picked(p);
      assert.equal(await p.locator('[data-now]').textContent(), '10분, IT');
      await bar.locator('[data-mood="any"]').click();
      await picked(p);
      assert.equal(await p.locator('[data-now]').textContent(), '10분, 아무거나');
    }, { ...PC, isMobile: false, hasTouch: false }),

    check('장르와 채널 페이지에서 바로 고른다', async (p) => {
      await p.goto(`${URL_}genre/funny/`);
      await p.screenshot({ path: 'screenshots/13-장르-390.png', fullPage: true });
      await noOverflow(p);
      await p.getByRole('link', { name: '숏박스' }).click();
      await p.screenshot({ path: 'screenshots/14-채널-390.png', fullPage: true });
      await noOverflow(p);
      await p.getByRole('link', { name: /하나 골라주세요/ }).click();
      await picked(p);
      assert.equal(p.url(), URL_);
      assert.equal(await p.locator('[data-channel]').textContent(), '숏박스');
      await p.goBack();
      assert.match(p.url(), /channel\/shortbox\/$/);
    }),

    check('공유 창으로 보내고, 취소는 조용히 넘어간다', async (p) => {
      await p.addInitScript(() => {
        const w = window as unknown as { sent: ShareData[]; cancel: boolean };
        w.sent = [];
        navigator.share = async (d) => { if (w.cancel) throw new DOMException('취소', 'AbortError'); w.sent.push(d!); };
      });
      await p.goto(URL_);
      await mood(p, '아무거나');
      await picked(p);
      await shot(p, '17-보내기-390');
      const button = p.getByRole('button', { name: '친구에게 보내기' });
      await button.click();
      await p.locator('[data-act="share"]:enabled').waitFor();
      const [sent] = await p.evaluate(() => (window as unknown as { sent: ShareData[] }).sent);
      const url = new URL(sent.url!);
      assert.equal(url.origin + url.pathname, URL_);
      assert.equal(url.searchParams.get('time'), '20');
      assert.ok(['funny', 'mukbang', 'travel', 'animal', 'movie', 'it', 'money'].includes(url.searchParams.get('mood')!), '실제 장르가 아니에요');
      assert.equal(url.searchParams.get('v'), (await shown(p))[0]);
      await p.evaluate(() => { (window as unknown as { cancel: boolean }).cancel = true; });
      await button.click();
      await p.locator('[data-act="share"]:enabled').waitFor();
      assert.equal(await p.locator('[data-share-note]').textContent(), '');
      // 받은 사람에게 같은 영상이 열린다. 이미 본 영상이어도 열린다
      const sentTitle = await title(p);
      await p.goto(sent.url!);
      await picked(p);
      assert.equal(await title(p), sentTitle);
      assert.equal(await p.locator('[data-message]').textContent(), '');
      assert.equal(p.url(), URL_);
      await p.locator('[data-act="next"]').click();
      await picked(p);
      assert.equal(new Set(await shown(p)).size, 2);
    }),

    check('공유 창이 없으면 주소를 복사하고, 복사도 막히면 주소를 보여준다', async (p) => {
      await p.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined });
        const w = window as unknown as { copied: string; blocked: boolean };
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { if (w.blocked) throw new DOMException('막힘', 'NotAllowedError'); w.copied = t; } } });
      });
      await p.goto(URL_);
      await mood(p, '웃긴 거');
      await picked(p);
      await p.getByRole('button', { name: '친구에게 보내기' }).click();
      await p.getByText('주소를 복사했어요').waitFor();
      await shot(p, '18-주소-복사-1280');
      assert.match(await p.evaluate(() => (window as unknown as { copied: string }).copied), /\/sikgi\/\?time=20&mood=funny&v=[\w-]{11}$/);
      await p.evaluate(() => { (window as unknown as { blocked: boolean }).blocked = true; });
      await p.getByRole('button', { name: '친구에게 보내기' }).click();
      await p.getByText('주소를 복사하지 못했어요').waitFor();
      await noOverflow(p);
      await p.locator('[data-act="next"]').click();
      await picked(p);
      assert.equal(await p.locator('[data-share-note]').textContent(), '');
    }, { ...PC, isMobile: false, hasTouch: false }),

    check('목록에 없는 영상이나 잘못된 공유 주소도 오류 없이 처리한다', async (p) => {
      const gone = p.getByText('보내준 영상이 지금 목록에 없어서');
      for (const v of ['AAAAAAAAAAA', '%3Cimg%20src=x%20onerror=alert(1)%3E', 'x'.repeat(3000), '%E0%A4%A']) {
        await p.goto(`${URL_}?time=20&mood=funny&v=${v}`);
        await picked(p);
        await gone.waitFor();
        assert.equal(await p.locator('[data-now]').textContent(), '20분, 웃긴 거');
      }
      await shot(p, '19-없는-영상-390');
      for (const q of ['time=40&mood=mukbang&v=AAAAAAAAAAA', 'time=99&mood=funny&v=AAAAAAAAAAA', 'time=20&mood=__proto__&v=AAAAAAAAAAA', 'v=AAAAAAAAAAA']) {
        await p.goto(`${URL_}?${q}`);
        await p.locator('#pick').getByText('보내준 영상이 지금 목록에 없어요').waitFor();
        assert.equal(p.url(), URL_);
      }
      await noOverflow(p);
      await shot(p, '20-막힌-칸-공유-390');
      // 다른 장르의 영상 ID는 이 조건의 목록에 없는 것으로 본다
      const other = (await listIds(p, 'it-20'))[0];
      await p.goto(`${URL_}?time=20&mood=funny&v=${other}`);
      await gone.waitFor();
      // 목록을 못 받았다가 다시 시도해도 받은 영상을 잊지 않는다
      const id = (await listIds(p, 'funny-20'))[0];
      await p.route('**/videos/*.json', (r) => r.abort());
      await p.goto(`${URL_}?time=20&mood=funny&v=${id}`);
      await p.getByText('영상 목록을 받지 못했어요').waitFor();
      await p.unroute('**/videos/*.json');
      await p.getByRole('button', { name: '다시 시도' }).click();
      await picked(p);
      assert.deepEqual(await shown(p), [id]);
    }),

    check('나머지 페이지와 잘못된 주소', async (p) => {
      for (const path of ['about/', 'privacy/', 'terms/']) {
        await p.goto(URL_ + path);
        await noOverflow(p);
        await p.screenshot({ path: `screenshots/15-${path.slice(0, -1)}-390.png`, fullPage: true });
      }
      await p.goto(`${URL_}?time=99&mood=zzz`);
      await p.locator('#pick').waitFor();
      assert.equal(p.url(), URL_);
      const res = await p.goto(`${URL_}channel/none/`);
      assert.equal(res!.status(), 404);
    }),

    check('자바스크립트 없이도 무엇을 어디서 고르는지 읽힌다', async (p) => {
      const genres = JSON.parse(readFileSync('genres.json', 'utf8')) as Genre[];
      assert.deepEqual(inspect('dist', genres, ['not-a-real-key-1', 'not-a-real-key-2'], JSON.parse(readFileSync('data/genrank.json', 'utf8')) as Genrank), []);
      await p.goto(URL_);
      await p.getByText('밥 먹는 시간에 맞는 유튜브 영상을 하나만 골라드려요').waitFor();
      const rows = p.locator('#where li');
      assert.equal(await rows.count(), 7);
      for (const [i, g] of genres.entries()) {
        const row = rows.nth(i);
        assert.match((await row.textContent())!, /\d+곳 중 \d+곳.*모두 꼽은 채널/s);
        assert.match((await row.locator('[role="img"]').getAttribute('aria-label'))!, /^나온 곳 \d+곳 중 AI \d+곳이 모두 꼽은 채널 \d+곳$/);
        assert.ok(await row.locator(`a[href="https://www.genrank.com/ko-kr/q/${g.questionSlug}"]`).isVisible());
        assert.ok(await row.locator(`a[href="/sikgi/genre/${g.slug}/"]`).isVisible());
      }
      assert.equal(await p.locator('[data-expired]').isVisible(), false);
      assert.match((await p.locator('#today').textContent())!, /\d+월 \d+일에 고른 한 편: 20분, .+\d+분.*AI \d+곳 중 \d+곳이 추천한 채널이에요.*영상 목록은 \d+월 \d+일에 받았어요/s);
    }, { javaScriptEnabled: false }),

    check('오늘의 한 편을 누르면 그 영상이 열리고, 본 영상이어도 열린다', async (p) => {
      await p.goto(URL_);
      const today = (await p.locator('[data-today-title]').textContent())!;
      const id = new URL((await p.locator('#today a.main').getAttribute('href'))!, URL_).searchParams.get('v')!;
      for (let i = 0; i < 2; i++) {
        await p.getByRole('link', { name: '이거 볼래요' }).click();
        await picked(p);
        assert.equal(await title(p), today);
        assert.deepEqual(await shown(p), [id]);
        assert.equal(await p.locator('[data-message]').textContent(), '');
        assert.equal(await p.locator('#today').isVisible(), false);
        assert.equal(p.url(), URL_);
        assert.equal(await p.evaluate(() => (window as unknown as { vars: { autoplay: number } }).vars.autoplay), 0);
        assert.deepEqual(await seenIds(p), [id]);
        await enter(p);
      }
      // 직접 고른 것이 아니라서 지난번처럼에는 남지 않는다
      assert.equal(await p.locator('[data-back]').isVisible(), false);
    }),

    check('목록이 48시간보다 오래되면 날짜와 함께 알린다', async (p) => {
      const { collectedAt } = JSON.parse(readFileSync('dist/version.json', 'utf8')) as { collectedAt: string };
      const at = Date.parse(collectedAt);
      await p.clock.setFixedTime(at + 48 * 3_600_000);
      await p.goto(URL_);
      assert.match((await p.locator('#today [data-list]').textContent())!, /^영상 목록은 \d+월 \d+일에 받았어요\.$/);
      await p.clock.setFixedTime(at + 48 * 3_600_000 + 1);
      await p.reload();
      const stale = /^새 목록을 받지 못해서 \d+월 \d+일 목록으로 골라드려요\.$/;
      assert.match((await p.locator('#today [data-list]').textContent())!, stale);
      await mood(p, '웃긴 거');
      await picked(p);
      assert.match((await p.locator('.source [data-list]').textContent())!, stale);
      await shot(p, '40-오래된-목록-390');
    }),

    check('GenRank 확인이 48시간 넘게 안 되면 측정한 주와 함께 알리고, 유튜브 목록 안내와 섞이지 않는다', async (p) => {
      const { week } = JSON.parse(readFileSync('dist/version.json', 'utf8')) as { week: string };
      const html = await (await p.request.get(URL_)).text();
      assert.ok(!html.includes('확인하지 못해서'), '첫 HTML에 문구가 있어요');
      const now = Date.now();
      const open = async (checkedAt: number, collectedAt: number) => {
        await p.unroute(URL_);
        await p.route(URL_, (r) => r.fulfill({ contentType: 'text/html', body: html
          .replace(/"checkedAt":"[^"]*"/, `"checkedAt":"${new Date(checkedAt).toISOString()}"`)
          .replace(/"collectedAt":"[^"]*"/, `"collectedAt":"${new Date(collectedAt).toISOString()}"`) }));
        await enter(p);
      };
      const HOURS = 3_600_000;
      const want = `GenRank.com의 새 답을 확인하지 못해서 ${Number(week.slice(5, 7))}월 ${Number(week.slice(8))}일 주 답으로 보여드려요.`;
      await p.clock.setFixedTime(now);
      // 유튜브 목록만 오래됐거나, 정확히 48시간이면 알리지 않는다
      await open(now - 48 * HOURS, now - 49 * HOURS);
      assert.match((await p.locator('#today [data-list]').textContent())!, /^새 목록을 받지 못해서/);
      assert.equal(await p.locator('#where [data-old-answers]').isVisible(), false);
      assert.equal(await p.locator('#where [data-old-answers]').textContent(), '');
      await open(now - 48 * HOURS - 1, now);
      assert.match((await p.locator('#today [data-list]').textContent())!, /^영상 목록은/);
      assert.equal(await p.locator('#where [data-old-answers]').textContent(), want);
      assert.ok(await p.locator('#where [data-old-answers]').isVisible());
      await noOverflow(p);
      await p.locator('#where').screenshot({ path: 'screenshots/42-오래된-답-첫화면-390.png' });
      await mood(p, '웃긴 거');
      await picked(p);
      assert.equal(await p.locator('.source [data-old-answers]').textContent(), want);
      assert.ok(await p.locator('.source [data-old-answers]').isVisible());
      await noOverflow(p);
      await p.locator('.source').screenshot({ path: 'screenshots/42-오래된-답-영상-390.png' });
    }),

    ...['웃긴 거', '아무거나'].map((name) => check(`서버가 목록을 지웠으면 30일이 되기 전에도 만료를 안내한다 (${name})`, async (p) => {
      await p.route('**/videos/*.json', (r) => r.fulfill({ json: [] }));
      await p.goto(URL_);
      await mood(p, name);
      await p.getByText('영상 목록을 한동안 새로 받지 못해서').waitFor();
      assert.equal(await p.locator('#done').isVisible(), false);
      assert.equal(await p.locator('#today').isVisible(), false);
      assert.equal(await p.locator('#pick .mood:enabled').count(), 0);
      assert.equal(await p.locator('[data-back]').isVisible(), false);
      await shot(p, '41-목록-지움-390');
    })),

    check('잘 먹었습니다: 다른 거를 눌러도 이어서 재고, 새로고침과 뒤로 가기가 되고, 다음 끼니의 시간을 골라둔다', async (p) => {
      type W = { playing: () => void };
      const from = Date.now();
      const after = (min: number) => p.clock.setFixedTime(from + min * 60_000);
      const done = () => p.locator('[data-act="finish"]').click();
      const took = async () => { await p.locator('#meal').waitFor(); return (await p.locator('#meal h2').textContent())!.replace(/\s+/g, ' '); };
      await after(0);
      await p.goto(URL_);
      assert.equal(await p.locator('[data-last-meal]').isVisible(), false, '처음 온 사람에게 보여요');
      await mood(p, '웃긴 거');
      await picked(p);
      await p.waitForFunction(() => !!(window as unknown as W).playing);
      await after(2); // 재생하기 전의 2분은 세지 않는다
      await p.evaluate(() => (window as unknown as W).playing());
      await after(6);
      await p.locator('[data-act="next"]').click();
      await picked(p);
      await after(8);
      await p.reload();
      await picked(p);
      await after(15);
      assert.doesNotMatch((await p.locator('#result').innerText()), /재는 중|걸렸/);
      await done();
      assert.equal(await took(), '오늘 한 끼는 13분 걸렸어요');
      assert.equal(await p.locator('iframe').count(), 0, '영상이 멈추지 않았어요');
      assert.equal(await p.locator('.meal-kind').innerText().then((t) => t.replace(/\s+/g, ' ')), '냠냠 한 끼 10~15분에 먹는 사람은 100명 중 36명쯤이에요');
      assert.ok(await p.getByText('다음 끼니엔 이 시간에 맞춰 골라드려요').isVisible());
      assert.equal(await p.evaluate(() => document.activeElement!.tagName), 'H2');
      assert.equal(p.url(), URL_);
      await p.reload();
      assert.equal(await took(), '오늘 한 끼는 13분 걸렸어요');
      // 잘못 눌렀으면 돌아가서 이어서 잰다
      await p.goBack();
      await picked(p);
      await after(24);
      await done();
      assert.equal(await took(), '오늘 한 끼는 22분 걸렸어요');
      await p.getByRole('button', { name: '처음으로' }).click();
      await p.locator('#pick').waitFor();
      const ready = async () => {
        assert.equal(await p.locator('[data-last-meal]').textContent(), '지난 한 끼 22분');
        assert.equal(await p.locator('#pick [data-time="30"]').getAttribute('aria-pressed'), 'true');
        const box = (await p.locator('#pick .mood').last().boundingBox())!;
        assert.ok(box.y + box.height <= 844, '기분 버튼이 한 화면을 넘어요');
      };
      await ready();
      await enter(p);
      await ready();
      await shot(p, '61-지난-한-끼-390');
      // 새 영상을 고르면 새 끼니다. 3분이 안 되면 다음 끼니에 쓰지 않는다
      await mood(p, '여행');
      await picked(p);
      await after(26);
      await done();
      await p.getByRole('button', { name: '네, 다 먹었어요' }).click();
      assert.equal(await took(), '오늘 한 끼는 2분 걸렸어요');
      assert.equal(await p.locator('[data-meal-next]').isVisible(), false);
      assert.equal(await p.evaluate(() => localStorage.getItem('sikgi:last-meal')), '22');
    }),

    check('3분이 안 됐으면 묻고, 아직이면 보던 영상을 이어 튼다', async (p) => {
      type W = { playing: () => void; state: () => number };
      const from = Date.now();
      await p.clock.setFixedTime(from);
      await p.goto(URL_);
      await mood(p, '여행');
      await picked(p);
      await p.waitForFunction(() => !!(window as unknown as W).playing);
      await p.evaluate(() => (window as unknown as W).playing());
      const state = () => p.evaluate(() => (window as unknown as W).state());
      const finish = p.locator('[data-act="finish"]');
      await p.clock.setFixedTime(from + 3 * 60_000 - 1);
      const box = p.locator('#confirm-early');
      for (const close of [() => p.getByRole('button', { name: '아직 먹는 중이에요' }).click(), () => p.keyboard.press('Escape'), () => p.mouse.click(5, 5)]) {
        await finish.click();
        await box.getByText('벌써 다 드셨어요?').waitFor();
        assert.equal(await p.evaluate(() => document.activeElement!.textContent), '아직 먹는 중이에요');
        assert.equal(await state(), 2, '영상이 멈추지 않았어요');
        await close();
        await box.waitFor({ state: 'hidden' });
        await p.waitForFunction(() => (window as unknown as W).state() === 1);
        assert.ok(await p.locator('#result').isVisible());
      }
      await p.clock.setFixedTime(from + 3 * 60_000);
      await finish.click();
      await p.getByText('3분 걸렸어요').waitFor();
      assert.equal(await box.isVisible(), false);
    }),

    check('떠난 지 1시간이나 시작한 지 2시간이 넘으면 새로 재고, 저장값이 깨져도 이어진다', async (p) => {
      const from = Date.now();
      const after = (min: number) => p.clock.setFixedTime(from + min * 60_000);
      const back = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      const finish = () => p.locator('[data-act="finish"]').click();
      await after(0);
      await p.goto(URL_);
      await mood(p, '웃긴 거');
      await picked(p);
      await after(60);
      await back();
      await after(121);
      await finish();
      await p.getByText('시간을 처음부터 다시 재요').waitFor();
      await after(127);
      await finish();
      await p.getByText('6분 걸렸어요').waitFor();
      await p.goBack();
      await picked(p);
      await after(189);
      await back(); // 떠난 지 1시간 넘게 지나 돌아왔다
      await after(196);
      await finish();
      await p.getByText('7분 걸렸어요').waitFor();
      for (const bad of ['{', '7', '{"shown":"x"}', JSON.stringify({ shown: from + 1e9, played: null, seen: from + 1e9, done: false })]) {
        await enter(p);
        await p.evaluate((x) => { localStorage.setItem('sikgi:meal', x); localStorage.setItem('sikgi:last-meal', x === '7' ? '99' : x); }, bad);
        await enter(p);
        assert.equal(await p.locator('[data-last-meal]').isVisible(), false);
        assert.equal(await p.locator('#pick [data-time="20"]').getAttribute('aria-pressed'), 'true');
        await mood(p, '웃긴 거');
        await picked(p);
        await finish();
        await p.getByText('벌써 다 드셨어요?').waitFor();
      }
    }),

    check('저장이 막힌 브라우저에서도 그 방문 동안 잰다', async (p) => {
      await p.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('막힘', 'SecurityError'); } }));
      const from = Date.now();
      await p.clock.setFixedTime(from);
      await p.goto(URL_);
      await mood(p, '웃긴 거');
      await picked(p);
      await p.clock.setFixedTime(from + 9 * 60_000);
      await p.locator('[data-act="finish"]').click();
      await p.getByText('9분 걸렸어요').waitFor();
      assert.equal(await p.locator('[data-meal-next]').isVisible(), false, '저장하지 못했는데 다음 끼니를 약속해요');
    }),

    check('한 끼 카드는 공유 창으로 보내고, 취소하면 조용히 끝난다 (휴대폰)', async (p) => {
      type W = { sent: { text?: string; url?: string; files?: { name: string; type: string; size: number }[] }[]; mode: string };
      await p.addInitScript(() => {
        const w = window as unknown as W;
        w.sent = [];
        Object.assign(navigator, {
          canShare: () => w.mode !== 'nofile',
          share: async (d: ShareData) => {
            if (w.mode === 'cancel') throw new DOMException('취소', 'AbortError');
            w.sent.push({ text: d.text, url: d.url, files: d.files?.map((f) => ({ name: f.name, type: f.type, size: f.size })) });
          },
        });
      });
      const from = Date.now();
      await p.clock.setFixedTime(from);
      await p.goto(URL_);
      await mood(p, '웃긴 거');
      await picked(p);
      await p.clock.setFixedTime(from + 13 * 60_000);
      await p.locator('[data-act="finish"]').click();
      const send = p.getByRole('button', { name: '내 한 끼 카드 보내기' });
      const save = p.getByRole('button', { name: '카드 이미지 저장' });
      await send.click();
      await p.waitForFunction(() => (window as unknown as W).sent.length === 1);
      await save.click();
      await p.waitForFunction(() => (window as unknown as W).sent.length === 2);
      const [a, b] = await p.evaluate(() => (window as unknown as W).sent);
      assert.deepEqual([a.text, a.url], ['내 한 끼는 13분, 냠냠 한 끼예요. 너는 몇 분?', `${URL_}meal/13/`]);
      assert.deepEqual([b.files![0].name, b.files![0].type], ['식기전에-한끼-13분.png', 'image/png']);
      assert.ok(b.files![0].size > 10_000);
      await p.evaluate(() => { (window as unknown as W).mode = 'cancel'; });
      for (const button of [send, save]) { await button.click(); await sleep(200); assert.equal(await p.locator('[data-meal-note]').textContent(), ''); assert.ok(await button.isEnabled()); }
      // 파일을 보낼 수 없는 휴대폰은 내려받는다
      await p.evaluate(() => { (window as unknown as W).mode = 'nofile'; });
      const [file] = await Promise.all([p.waitForEvent('download'), save.click()]);
      assert.equal(file.suggestedFilename(), '식기전에-한끼-13분.png');
    }),

    check('한 끼 카드는 공유 창이 없으면 주소를 복사하고, 그림을 내려받는다 (PC)', async (p) => {
      await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await p.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
      await p.route('**/card/*.png', (r) => r.abort());
      const from = Date.now();
      await p.clock.setFixedTime(from);
      await p.goto(URL_);
      await mood(p, '웃긴 거');
      await picked(p);
      await p.clock.setFixedTime(from + 30 * 60_000);
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // 화면을 계속 보고 있다
      await p.clock.setFixedTime(from + 61 * 60_000);
      await p.locator('[data-act="finish"]').click();
      await p.getByText('60분 넘게 걸렸어요').waitFor();
      await p.getByRole('button', { name: '내 한 끼 카드 보내기' }).click();
      await p.getByText('주소를 복사했어요').waitFor();
      assert.equal(await p.evaluate(() => navigator.clipboard.readText()), `${URL_}meal/60-plus/`);
      const save = p.getByRole('button', { name: '카드 이미지 저장' });
      await save.click();
      await p.getByText('카드 이미지를 받지 못했어요').waitFor();
      await p.unroute('**/card/*.png');
      const [file] = await Promise.all([p.waitForEvent('download'), save.click()]);
      assert.equal(file.suggestedFilename(), '식기전에-한끼-60분-넘게.png');
      await p.getByText('카드 이미지를 내려받았어요').waitFor();
    }, { ...PC, isMobile: false, hasTouch: false }),

    check('공유 주소는 자바스크립트 없이 읽히고, 그림이 있고, 고르기로 이어진다', async (p) => {
      for (const [slug, text] of [['1', '1분'], ['13', '13분'], ['60', '60분'], ['60-plus', '60분 넘게']]) {
        await p.goto(`${URL_}meal/${slug}/`);
        assert.equal(await p.title(), `친구의 한 끼는 ${text}, 나는 몇 분일까요?`);
        assert.equal(await p.locator('meta[name="robots"]').getAttribute('content'), 'noindex');
        const image = new URL((await p.locator('meta[property="og:image"]').getAttribute('content'))!);
        assert.equal(image.pathname, `/sikgi/og/meal-${slug}.png`);
        for (const path of [image.pathname, `/sikgi/card/${slug}.png`]) {
          const res = await p.request.get(new URL(path, URL_).href);
          assert.deepEqual([res.status(), res.headers()['content-type']], [200, 'image/png'], path);
        }
      }
      assert.ok(!(await (await p.request.get(`${URL_}sitemap.xml`)).text()).includes('/meal/'));
      assert.equal((await p.goto(`${URL_}meal/61/`))!.status(), 404);
      await p.goto(`${URL_}meal/13/`);
      await p.getByRole('link', { name: '밥 먹을 때 볼 영상 고르기' }).click();
      await p.locator('#pick').waitFor();
      assert.equal(p.url(), URL_);
      // 첫 화면의 한 끼 구역도 자바스크립트 없이 읽힌다
      assert.match((await p.locator('#how-long').innerText()).replace(/\s+/g, ' '), /내 한 끼는 몇 분일까요\?.*후루룩 한 끼 5분 미만 100명 중 9명쯤.*느긋한 한 끼 15분 이상 100명 중 11명쯤.*9,791명의 답/);
      assert.equal(await p.locator('#meal').isVisible(), false);
    }, { javaScriptEnabled: false }),

    ...[360, 390, 768, 1280].map((width) => check(`${width}px에서 넘치거나 잘리지 않고, 누르는 곳은 44px 이상이다`, async (p) => {
      const small = () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('a, button')]
        .filter((e) => e.offsetParent && !(getComputedStyle(e).display === 'inline')) // 문장 속 링크는 뺀다
        .filter((e) => e.getBoundingClientRect().height < 43.9).map((e) => `${e.textContent!.trim()} ${e.getBoundingClientRect().height}`));
      const cut = () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('h1, h2, h3, p, a, button, li, span')]
        .filter((e) => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 || e.getBoundingClientRect().right > innerWidth + 1)).map((e) => e.textContent!.trim().slice(0, 30)));
      const aligned = async (body: string) => {
        const [a, b] = await Promise.all([body, '.footer a'].map(async (s) => (await p.locator(s).first().boundingBox())!.x));
        assert.ok(Math.abs(a - b) < 1, `꼬리말 왼쪽 끝이 ${b}인데 본문(${body})은 ${a}예요`);
      };
      for (const [path, name] of [['', '첫화면'], ['genre/travel/', '장르'], ['channel/shortbox/', '채널'], ['about/', '소개'], ['privacy/', '개인정보'], ['terms/', '이용안내'], ['meal/13/', '초대'], ['meal/60-plus/', '초대-60분-넘게']]) {
        await p.goto(URL_ + path);
        await p.evaluate(() => document.fonts.ready);
        await noOverflow(p);
        assert.deepEqual(await small(), [], path);
        assert.deepEqual(await cut(), [], path);
        await aligned(path.startsWith('meal/') ? '.logo' : path ? '.body h2' : '#today h2');
        if (!path) await aligned('#how-long h2');
        await p.screenshot({ path: `screenshots/50-${name}-${width}.png`, fullPage: true });
      }
      await p.goto(URL_);
      await mood(p, '여행');
      await picked(p);
      await noOverflow(p);
      assert.deepEqual(await small(), [], '영상');
      if (width >= 900) await aligned('.player');
      await p.screenshot({ path: `screenshots/50-영상-${width}.png`, fullPage: true });
      const from = Date.now();
      for (const [min, name] of [[13, '결과'], [70, '결과-60분-넘게']] as const) {
        await p.clock.setFixedTime(from + min * 60_000);
        await p.locator('[data-act="finish"]').click();
        await p.locator('#meal').waitFor();
        await noOverflow(p);
        assert.deepEqual(await small(), [], name);
        assert.deepEqual(await cut(), [], name);
        await aligned('#meal .logo');
        await sleep(400);
        await p.screenshot({ path: `screenshots/50-${name}-${width}.png`, fullPage: true });
        await p.goBack();
        await picked(p);
      }
    }, width < 800 ? { viewport: { width, height: 844 }, deviceScaleFactor: 1 } : { ...PC, isMobile: false, hasTouch: false })),

    ...[[390, PHONE], [1280, { ...PC, isMobile: false, hasTouch: false }]].map(([w, opt]) =>
      check(`고르기 버튼이 한 화면에 다 보이고, 출처 영역은 고르기에서만 보인다 (${w})`, async (p) => {
        await p.goto(URL_);
        await p.evaluate(() => document.fonts.ready);
        const last = (await p.locator('#pick .mood').last().boundingBox())!;
        assert.ok(last.y + last.height <= p.viewportSize()!.height, `기분 버튼이 ${last.y + last.height}까지 내려가요`);
        await noOverflow(p);
        await p.screenshot({ path: `screenshots/21-첫화면-전체-${w}.png`, fullPage: true });
        await mood(p, '웃긴 거');
        await picked(p);
        assert.equal(await p.locator('#where').isVisible(), false);
        await p.goBack();
        await p.locator('#where').waitFor();
      }, opt as BrowserContextOptions)),

    ...[[390, PHONE], [1280, { ...PC, isMobile: false, hasTouch: false }]].map(([w, opt]) =>
      check(`담고, 바꾸고, 빼고, 지난번처럼 시작한다 (${w})`, async (p) => {
        type W = { playing: () => void; state: () => number };
        const later = p.locator('[data-act="later"]');
        const note = p.locator('[data-later-note]');
        const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('sikgi:later') ?? 'null') as { id: string; title: string } | null);
        const now = async () => (await shown(p)).at(-1)!;
        await p.goto(URL_);
        assert.equal(await p.locator('[data-back]').isVisible(), false, '처음 온 사람에게는 보이지 않아야 해요');
        await shot(p, `30-처음-${w}`);
        await mood(p, '웃긴 거');
        await picked(p);
        const first = await now();
        assert.match((await p.locator('[data-question]').textContent())!, /답 \d+편.*길이는 식기전에가 확인했어요/);
        // 담고, 다시 누르면 확인 없이 뺀다
        await later.click();
        assert.equal(await note.textContent(), '담아뒀어요. 다음에 오면 첫 화면에 있어요.');
        assert.equal(await later.textContent(), '담아둠');
        await shot(p, `31-담아둠-${w}`);
        await later.click();
        assert.equal(await stored(), null);
        assert.equal(await later.textContent(), '이따 볼래요');
        await later.click();
        assert.equal((await stored())!.id, first);
        const firstTitle = await title(p);
        // 다른 영상을 담으려 하면 묻는다
        await p.locator('[data-act="next"]').click();
        await picked(p);
        await p.waitForFunction(() => (window as unknown as { shown: string[] }).shown.length === 2);
        assert.equal(await later.textContent(), '이따 볼래요');
        assert.equal(await note.textContent(), '');
        const second = await now();
        const box = p.locator('#confirm-swap');
        const open = async () => { await later.click(); await box.waitFor(); };
        const gone = () => box.waitFor({ state: 'hidden' });
        await p.evaluate(() => (window as unknown as W).playing());
        await open();
        assert.equal(await p.evaluate(() => (window as unknown as W).state()), 2, '확인창이 열렸는데 멈추지 않았어요');
        assert.equal(await p.evaluate(() => document.activeElement?.textContent), '그대로 두기');
        assert.equal(await p.locator('[data-old-title]').textContent(), firstTitle);
        assert.equal(await p.locator('[data-new-title]').textContent(), await title(p));
        await noOverflow(p);
        await shot(p, `32-바꾸기-확인-${w}`);
        await p.keyboard.press('Escape');
        await gone();
        await p.waitForFunction(() => (window as unknown as W).state() === 1);
        await open();
        await box.locator('h2').click();
        assert.ok(await box.isVisible(), '창 안을 눌렀는데 닫혔어요');
        await p.mouse.click(5, 5);
        await gone();
        await open();
        await box.getByRole('button', { name: '그대로 두기' }).click();
        await gone();
        assert.equal((await stored())!.id, first);
        await open();
        await box.getByRole('button', { name: '새 영상으로 바꾸기' }).click();
        await gone();
        await p.getByText('담아뒀어요. 다음에').waitFor();
        assert.equal((await stored())!.id, second);
        // 보던 중에 담은 것은 이어서 봐도 남는다
        await p.evaluate(() => (window as unknown as W).playing());
        assert.equal((await stored())!.id, second);
        // 다시 온 사람
        await enter(p);
        await p.locator('[data-act="open-later"]').waitFor();
        assert.equal(await p.locator('[data-last-name]').textContent(), '20분, 웃긴 거');
        await p.evaluate(() => document.fonts.ready);
        const last = (await p.locator('#pick .mood').last().boundingBox())!;
        assert.ok(last.y + last.height <= p.viewportSize()!.height, `기분 버튼이 ${last.y + last.height}까지 내려가요`);
        await noOverflow(p);
        await shot(p, `33-다시-${w}`);
        // 담아둔 영상을 열고, 틀기 시작하면 지운다
        await p.locator('[data-act="open-later"]').click();
        await picked(p);
        await p.waitForFunction(() => (window as unknown as { shown?: string[] }).shown?.length);
        assert.equal(await now(), second);
        assert.equal(await later.textContent(), '담아둠');
        assert.ok(await stored(), '틀기 전에 지워졌어요');
        await p.evaluate(() => (window as unknown as W).playing());
        assert.equal(await stored(), null);
        assert.equal(await later.textContent(), '이따 볼래요');
        await p.goBack();
        await p.locator('[data-act="open-last"]').waitFor();
        assert.equal(await p.locator('[data-act="open-later"]').isVisible(), false);
        await shot(p, `34-지난번처럼만-${w}`);
        await p.locator('[data-act="open-last"]').click();
        await picked(p);
        assert.equal(await p.locator('[data-now]').textContent(), '20분, 웃긴 거');
      }, opt as BrowserContextOptions)),

    check('담아둔 영상이 목록에서 빠졌거나, 기한이 지났거나, 값이 깨져도 이어진다', async (p) => {
      const put = async (later: unknown, last: unknown) => {
        await enter(p);
        await p.evaluate(([a, b]) => { localStorage.setItem('sikgi:later', a); localStorage.setItem('sikgi:last', b); },
          [later, last].map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
        await p.reload();
      };
      const saved = { id: 'AAAAAAAAAAA', title: '<img src=x onerror=alert(1)>', name: '채널', sec: 762, time: 20, genre: 'funny', at: Date.now() };
      await put(saved, { time: 40, mood: 'mukbang' });
      assert.equal(await p.locator('[data-act="open-last"]').isVisible(), false, '막힌 칸인데 보여요');
      await p.locator('[data-act="open-later"]').click();
      await p.getByText('담아둔 영상이 지금 목록에 없어서, 같은 조건으로 다른 영상을 골랐어요.').waitFor();
      await picked(p);
      assert.equal(await p.locator('[data-now]').textContent(), '20분, 웃긴 거');
      assert.equal(await p.evaluate(() => localStorage.getItem('sikgi:later')), null);
      // 저장된 글은 글자로만 들어간다
      await put(saved, { time: 20, mood: 'it' });
      await p.locator('[data-act="open-last"]').click();
      await picked(p);
      await p.locator('[data-act="later"]').click();
      assert.equal(await p.locator('[data-old-title]').textContent(), saved.title);
      assert.equal(await p.locator('#confirm-swap img').count(), 0);
      // 칸이 막혔으면 알리고 고르기에 남는다
      await put({ ...saved, time: 40, genre: 'mukbang' }, 'null');
      await p.locator('[data-act="open-later"]').click();
      await p.locator('#pick').getByText('담아둔 영상이 지금 목록에 없어요').waitFor();
      assert.equal(await p.locator('[data-back]').isVisible(), false);
      for (const [a, b] of [[{ ...saved, at: Date.now() - 30 * 86_400_000 }, '{'], ['{', { time: 20, mood: '__proto__' }], ['[1]', '7']]) {
        await put(a, b);
        assert.equal(await p.locator('[data-back]').isVisible(), false);
        assert.equal(await p.evaluate(() => localStorage.getItem('sikgi:later')), null);
      }
    }),

    check('저장이 막히면 그 방문 동안만 담아둔다고 알린다', async (p) => {
      await p.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('막힘', 'SecurityError'); } }));
      await p.goto(URL_);
      assert.equal(await p.locator('[data-back]').isVisible(), false);
      await mood(p, '여행');
      await picked(p);
      await p.locator('[data-act="later"]').click();
      await p.getByText('저장이 막혀 있어서').waitFor();
      await p.goBack();
      await p.locator('[data-act="open-later"]').waitFor();
      assert.equal(await p.locator('[data-last-name]').textContent(), '20분, 여행');
    }),

    check('30일 넘은 데이터는 쓰지 않는다', async (p) => {
      await p.clock.setFixedTime(Date.now() + 31 * 86_400_000);
      await p.goto(URL_);
      await p.getByText('영상 목록을 한동안 새로 받지 못해서').waitFor();
      assert.equal(await p.locator('#pick .mood:enabled').count(), 0);
      assert.equal(await p.locator('#today').isVisible(), false, '기한이 지난 영상 제목이 보여요');
    }),

    check('좁은 화면과 큰 글씨에서도 넘치지 않는다', async (p) => {
      await p.goto(URL_);
      await p.evaluate(() => localStorage.setItem('sikgi:last', '{"time":40,"mood":"movie"}'));
      await p.reload();
      await p.addStyleTag({ content: 'html{font-size:150%}' });
      await noOverflow(p);
      await mood(p, '먹방');
      await picked(p);
      await noOverflow(p);
      await shot(p, '16-320-큰글씨');
    }, { viewport: { width: 320, height: 640 } }),
  ]);
} finally {
  await browser.close();
  await server.stop();
}
console.log(failed.length ? `\n실패 ${failed.length}개` : '\n모두 통과');
process.exitCode = failed.length ? 1 : 0;
