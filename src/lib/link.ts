/** /sikgi/ 아래 주소 */
export const link = (path = '') => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path}`;

/** 영상 하나를 여는 주소. 브라우저의 "친구에게 보내기"와 같은 모양이다 */
export const videoLink = (time: number, mood: string, v: string) =>
  link(`?${new URLSearchParams({ time: String(time), mood, v })}`);

export const pickLink = (time: number, mood: string, channel?: string) =>
  link(`?${new URLSearchParams({ time: String(time), mood, ...(channel && { channel }) })}`);
