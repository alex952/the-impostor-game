import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { QuestionLoader, QuestionPoolExhaustedError } from './question-loader.js';

const TINY_POOL = [
  {
    id: 'q-001',
    category: 'random',
    group_question: 'What is your favourite breakfast?',
    impostor_question: 'What is your favourite lunch?'
  },
  {
    id: 'q-002',
    category: 'random',
    group_question: 'Name a sport played on grass',
    impostor_question: 'Name a sport played on ice'
  },
  {
    id: 'q-003',
    category: 'random',
    group_question: 'A song you cannot get out of your head',
    impostor_question: 'A film you cannot stop quoting'
  }
];

let tempDir: string;

function writePoolFile(name: string, contents: string): string {
  const path = join(tempDir, name);
  writeFileSync(path, contents, 'utf8');
  return path;
}

beforeAll(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'question-loader-'));
});

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe('QuestionLoader', () => {
  it('loads the real questions.json and reports 200+ pairs', () => {
    const loader = new QuestionLoader();
    expect(loader.count()).toBeGreaterThanOrEqual(200);
  });

  it('rejects malformed JSON with a clear error', () => {
    const filePath = writePoolFile('broken.json', '{ not valid json');
    expect(() => new QuestionLoader({ filePath })).toThrow(/Failed to parse questions JSON/);
  });

  it('rejects JSON that fails schema validation', () => {
    const filePath = writePoolFile(
      'invalid.json',
      JSON.stringify([
        { id: 'not-an-id', category: 'random', group_question: 'a', impostor_question: 'b' }
      ])
    );
    expect(() => new QuestionLoader({ filePath })).toThrow(/Invalid question pool/);
  });

  it('pickPair excludes ids in the exclude set', () => {
    const filePath = writePoolFile('tiny.json', JSON.stringify(TINY_POOL));
    const loader = new QuestionLoader({ filePath });

    const excluded = new Set(['q-001', 'q-003']);
    for (let i = 0; i < 20; i += 1) {
      const pick = loader.pickPair('random', excluded);
      expect(pick.groupQuestionId).toBe('q-002');
      expect(pick.impostorQuestionId).toBe('q-002');
    }
  });

  it('pickPair throws QuestionPoolExhaustedError when all ids are excluded', () => {
    const filePath = writePoolFile('exhaust.json', JSON.stringify(TINY_POOL));
    const loader = new QuestionLoader({ filePath });

    const excluded = new Set(TINY_POOL.map((p) => p.id));
    expect(() => loader.pickPair('random', excluded)).toThrow(QuestionPoolExhaustedError);
  });

  it('getPair returns the matching pair or undefined', () => {
    const filePath = writePoolFile('getpair.json', JSON.stringify(TINY_POOL));
    const loader = new QuestionLoader({ filePath });

    const found = loader.getPair('q-002');
    expect(found?.group_question).toBe('Name a sport played on grass');
    expect(found?.impostor_question).toBe('Name a sport played on ice');

    expect(loader.getPair('q-999')).toBeUndefined();
  });

  it('uses the injected rng to deterministically pick a known pair', () => {
    const filePath = writePoolFile('rng.json', JSON.stringify(TINY_POOL));
    const loader = new QuestionLoader({ filePath });

    const pickFirst = loader.pickPair('random', undefined, () => 0);
    expect(pickFirst.groupQuestionId).toBe('q-001');

    const pickMiddle = loader.pickPair('random', undefined, () => 0.5);
    expect(pickMiddle.groupQuestionId).toBe('q-002');

    const pickLast = loader.pickPair('random', undefined, () => 0.9999);
    expect(pickLast.groupQuestionId).toBe('q-003');
  });

  it('uses the injected rng with an exclude set against the candidate subset', () => {
    const filePath = writePoolFile('rng-excl.json', JSON.stringify(TINY_POOL));
    const loader = new QuestionLoader({ filePath });

    const excluded = new Set(['q-001']);
    const pickFirstOfRemaining = loader.pickPair('random', excluded, () => 0);
    expect(pickFirstOfRemaining.groupQuestionId).toBe('q-002');

    const pickLastOfRemaining = loader.pickPair('random', excluded, () => 0.9999);
    expect(pickLastOfRemaining.groupQuestionId).toBe('q-003');
  });
});
