import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');
const readme = read('README.md');

/** "// 파일" 아래에 적힌 코드. 빈 줄은 사이를 건너뛰었다는 뜻이다 */
function quoted(lang: string) {
  const block = new RegExp('```' + lang + '\\n(.*?)\\n```', 's').exec(readme)![1];
  return { lines: block.split('\n').length, parts: block.split(/^\/\/ (?=src\/)/m).slice(1).flatMap((p) => {
    const [file, ...code] = p.trimEnd().split('\n');
    return code.join('\n').split('\n\n').map((piece) => ({ file, piece }));
  }) };
}

test('README에 보여주는 코드는 실제 파일의 이어진 줄과 같다', () => {
  for (const [lang, count, limit, files] of [
    ['ts', 5, 12, ['src/scripts/problems.ts', 'src/scripts/app.ts']],
    ['astro', 3, 10, ['src/pages/genre/[slug].astro', 'src/layouts/Base.astro']],
  ] as const) {
    const { lines, parts } = quoted(lang);
    assert.equal(parts.length, count);
    assert.ok(lines <= limit, `${lang} ${lines}줄`);
    assert.deepEqual([...new Set(parts.map((p) => p.file))], files);
    for (const { file, piece } of parts) assert.ok(`\n${read(file)}`.includes(`\n${piece}\n`), `${file}에 없는 코드예요:\n${piece}`);
  }
});

test('README와 docs에 적은 코드 위치가 실제로 있다', () => {
  let found = 0;
  for (const doc of ['README.md', 'docs/problems.md', 'docs/design.md', 'docs/meal.md']) {
    for (const [, path, names] of read(doc).matchAll(/`([\w./[\]-]+\.(?:ts|astro|css))`의 ((?:`\w+`(?:, )?)+)/g)) {
      const file = ['', 'src/scripts/', 'src/lib/'].map((d) => d + path).find(existsSync);
      assert.ok(file, `${doc}: ${path}가 없어요`);
      for (const [, name] of names.matchAll(/`(\w+)`/g)) { found++; assert.match(read(file), new RegExp(`\\b${name}\\b`), `${doc}: ${file}에 ${name}이 없어요`); }
    }
  }
  assert.ok(found > 30, `${found}개만 찾았어요`);
});

test('README는 6,300자 이하이고, API 경로와 실행 방법이 앞에 있다', () => {
  assert.ok(readme.length <= 6300, `${readme.length}자`);
  assert.ok(readme.indexOf('## 사용한 GenRank API 경로') <= 720);
  assert.ok(readme.indexOf('## 실행 방법') <= 1165);
});
