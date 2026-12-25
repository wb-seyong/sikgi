// 유튜브 플레이어. 영상 화면에 들어왔을 때만 스크립트를 받는다
import { WAIT_LIMIT } from './problems.ts';

declare global {
  interface Window { onYouTubeIframeAPIReady?: () => void }
}

let api: Promise<void> | null = null;

function loadApi(): Promise<void> {
  api ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => { api = null; script.remove(); reject(new Error('player')); };
    const timer = setTimeout(fail, WAIT_LIMIT);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); resolve(); };
    script.onerror = () => { clearTimeout(timer); fail(); };
    script.src = 'https://www.youtube.com/iframe_api';
    document.head.append(script);
  });
  return api;
}

export class Player {
  private yt: YT.Player | null = null;
  private wanted = '';
  private box: HTMLElement;
  private on: { error: () => void; play: (first: boolean) => void };
  private held = false;

  constructor(box: HTMLElement, on: { error: () => void; play: (first: boolean) => void }) {
    this.box = box;
    this.on = on;
  }

  /** 영상을 올려두기만 한다. 재생은 사용자가 누른다 */
  async show(id: string) {
    this.close();
    this.wanted = id;
    await loadApi();
    if (this.wanted !== id) return; // 기다리는 동안 다른 영상으로 바뀌었다
    const spot = document.createElement('div');
    this.box.replaceChildren(spot);
    let first = true;
    const mine = (run: () => void) => () => { if (this.wanted === id) run(); };
    this.yt = new YT.Player(spot, {
      videoId: id,
      width: '100%',
      height: '100%',
      playerVars: { autoplay: 0, playsinline: 1, rel: 0, hl: 'ko', origin: location.origin },
      events: {
        onError: mine(this.on.error),
        onStateChange: (e) => { if (e.data === YT.PlayerState.PLAYING) mine(() => { this.on.play(first); first = false; })(); },
      },
    });
  }

  /** 확인창이 열려 있는 동안 멈춘다. 틀고 있던 것만 resume에서 이어진다 */
  pause() {
    if (!this.yt) return; // 플레이어를 못 받았으면 YT도 없다
    const state = this.yt?.getPlayerState?.();
    this.held = state === YT.PlayerState?.PLAYING || state === YT.PlayerState?.BUFFERING;
    if (this.held) this.yt!.pauseVideo();
  }

  resume() {
    if (this.held) this.yt?.playVideo();
    this.held = false;
  }

  close() {
    this.wanted = '';
    this.held = false;
    this.yt?.destroy();
    this.yt = null;
    this.box.replaceChildren();
  }
}
