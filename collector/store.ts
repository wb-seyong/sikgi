import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const readJson = <T>(path: string): T | null =>
  existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;

export function writeJson(path: string, data: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(data));
  renameSync(`${path}.tmp`, path);
}

/** 새 폴더를 다 만든 뒤 이름만 바꿔 교체한다. 중간에 실패하면 이전 폴더가 그대로 남는다 */
export function replaceDir(dir: string, files: Record<string, unknown>) {
  const next = `${dir}.new`;
  const old = `${dir}.old`;
  rmSync(next, { recursive: true, force: true });
  mkdirSync(next, { recursive: true });
  for (const [name, data] of Object.entries(files)) writeFileSync(join(next, name), JSON.stringify(data));
  rmSync(old, { recursive: true, force: true });
  if (existsSync(dir)) renameSync(dir, old);
  try {
    renameSync(next, dir);
  } catch (e) {
    if (existsSync(old)) renameSync(old, dir);
    throw e;
  }
  rmSync(old, { recursive: true, force: true });
}

/** 지난 실행이 교체 도중에 끊겼으면 이전 폴더를 되돌리고, 남은 임시 폴더를 치운다 */
export function recoverDir(dir: string) {
  if (!existsSync(dir) && existsSync(`${dir}.old`)) renameSync(`${dir}.old`, dir);
  for (const x of ['old', 'new']) rmSync(`${dir}.${x}`, { recursive: true, force: true });
}
