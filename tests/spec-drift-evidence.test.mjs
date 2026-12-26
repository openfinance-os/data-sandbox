import { describe, expect, it } from 'vitest';
import { driftedFiles } from '../tools/spec-drift-evidence.mjs';

const sha = 'a'.repeat(64);

describe('spec-drift evidence', () => {
  it('finds the drifted domains and our vendored copy of each', () => {
    const report = [
      'Official consolidated errata revision changed; review every correction even if the numbered group is unchanged.',
      `banking: effective file/path changed (dist/standards/v2.1-errata4/uae-account-information-openapi.yaml, ${sha})`,
    ].join('\n');
    expect(driftedFiles(report)).toEqual([
      {
        id: 'banking',
        file: 'dist/standards/v2.1-errata4/uae-account-information-openapi.yaml',
        ours: 'spec/uae-account-information-openapi.yaml',
      },
    ]);
  });

  it('ignores an unknown domain and a path that leaves the checkout', () => {
    expect(
      driftedFiles(`nope: effective file/path changed (dist/standards/v2.1/x.yaml, ${sha})`),
    ).toEqual([]);
    expect(
      driftedFiles(`atm: effective file/path changed (dist/standards/../../x.yaml, ${sha})`),
    ).toEqual([]);
  });
});
