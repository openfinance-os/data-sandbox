// The rules the December 2026 interface clean-up settled on: nothing
// under 12px, no shouted capitals, no coloured bar down one side of a box.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SRC = new URL('../src/', import.meta.url);
const files = readdirSync(SRC).filter((f) => /\.(css|html)$/.test(f));

describe('interface style floor', () => {
  it.each(files)('%s', (file) => {
    const css = readFileSync(new URL(file, SRC), 'utf8');
    const small = [...css.matchAll(/font-size:\s*([\d.]+)px/g)].filter((m) => Number(m[1]) < 12);
    expect(small.map((m) => m[0])).toEqual([]);
    expect(css).not.toMatch(/text-transform:\s*uppercase/);
    expect(css).not.toMatch(/border-(?:inline-start|left):\s*[2-9]px solid/);
  });
});
