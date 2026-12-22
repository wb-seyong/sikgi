// 유튜브 플레이어. 영상 화면에 들어왔을 때만 스크립트를 받는다
declare global {
  interface Window { onYouTubeIframeAPIReady?: () => void }
}

let api: Promise<void> | null = null;

function loadApi(): Promise<void> {
  api ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => { api = null; script.remove(); reject(new Error('player')); };
    const timer = setTimeout(fail, 15_000);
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
  private on: { error: () => void; play: () => void };

  constructor(box: HTMLElement, on: { error: () => void; play: () => void }) {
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
    const mine = (run: () => void) => () => { if (this.wanted === id) run(); };
    this.yt = new YT.Player(spot, {
      videoId: id,
      width: '100%',
      height: '100%',
      playerVars: { autoplay: 0, playsinline: 1, rel: 0, hl: 'ko', origin: location.origin },
      events: {
        onError: mine(this.on.error),
        onStateChange: (e) => { if (e.data === YT.PlayerState.PLAYING) mine(this.on.play)(); },
      },
    });
  }

  close() {
    this.wanted = '';
    this.yt?.destroy();
    this.yt = null;
    this.box.replaceChildren();
  }
}
