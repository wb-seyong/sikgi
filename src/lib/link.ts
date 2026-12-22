/** /sikgi/ 아래 주소 */
export const link = (path = '') => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path}`;

export const pickLink = (time: number, mood: string, channel?: string) =>
  link(`?${new URLSearchParams({ time: String(time), mood, ...(channel && { channel }) })}`);
