import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type {
  Locale,
  QuestionCategory,
  QuestionPair,
  QuestionPool,
  QuestionTranslation
} from '@impostor/shared';
import { questionPoolSchema } from '@impostor/shared';

/**
 * Thrown when {@link QuestionLoader.pickPair} is called with an exclude set
 * that covers every pair in the pool. The round runner relies on this to
 * detect that a single game has exhausted the question pool.
 */
export class QuestionPoolExhaustedError extends Error {
  constructor(poolSize: number) {
    super(`Question pool exhausted: all ${poolSize} pairs are excluded`);
    this.name = 'QuestionPoolExhaustedError';
  }
}

/** Pluggable dependencies, injectable for deterministic tests. */
export interface QuestionLoaderOptions {
  /** Override the on-disk location of `questions.json`. */
  filePath?: string;
}

const DEFAULT_QUESTIONS_PATH = fileURLToPath(new URL('../../data/questions.json', import.meta.url));

export class QuestionLoader {
  private readonly pool: ReadonlyArray<QuestionPair>;
  private readonly byId: ReadonlyMap<string, QuestionPair>;
  private readonly byCategory: ReadonlyMap<QuestionCategory, ReadonlyArray<QuestionPair>>;

  constructor(options: QuestionLoaderOptions = {}) {
    const filePath = options.filePath ?? DEFAULT_QUESTIONS_PATH;
    const raw = readFileSync(filePath, 'utf8');

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`Failed to parse questions JSON at ${filePath}: ${message}`);
    }

    const result = questionPoolSchema.safeParse(parsed);
    if (!result.success) {
      throw new Error(
        `Invalid question pool at ${filePath}: ${result.error.issues
          .map((i) => `${i.path.join('.')} ${i.message}`)
          .join('; ')}`
      );
    }

    const pool: QuestionPool = result.data;
    this.pool = pool;
    this.byId = new Map(pool.map((pair) => [pair.id, pair]));

    const byCategory = new Map<QuestionCategory, QuestionPair[]>();
    for (const pair of pool) {
      const bucket = byCategory.get(pair.category);
      if (bucket) {
        bucket.push(pair);
      } else {
        byCategory.set(pair.category, [pair]);
      }
    }
    this.byCategory = byCategory;
  }

  count(): number {
    return this.pool.length;
  }

  getPair(id: string): QuestionPair | undefined {
    return this.byId.get(id);
  }

  /**
   * Resolve the localised text for a question pair. Returns `undefined` when
   * either the pair id is unknown or the locale has no entry for that pair.
   */
  getTexts(id: string, locale: Locale): QuestionTranslation | undefined {
    return this.byId.get(id)?.translations[locale];
  }

  /**
   * Pick a random pair drawn from the union of `categories`, excluding any id
   * in `excludeIds`. Throws {@link QuestionPoolExhaustedError} when the
   * filtered candidate set is empty.
   */
  pickPair(
    categories: readonly QuestionCategory[],
    excludeIds?: ReadonlySet<string>,
    rng: () => number = Math.random
  ): { groupQuestionId: string; impostorQuestionId: string; category: QuestionCategory } {
    if (categories.length === 0) {
      throw new QuestionPoolExhaustedError(this.pool.length);
    }

    const seen = new Set<string>();
    const candidates: QuestionPair[] = [];
    for (const category of categories) {
      const bucket = this.byCategory.get(category);
      if (!bucket) continue;
      for (const pair of bucket) {
        if (seen.has(pair.id)) continue;
        if (excludeIds?.has(pair.id)) continue;
        seen.add(pair.id);
        candidates.push(pair);
      }
    }

    if (candidates.length === 0) {
      throw new QuestionPoolExhaustedError(this.pool.length);
    }

    const index = Math.floor(rng() * candidates.length);
    const safeIndex = Math.min(Math.max(index, 0), candidates.length - 1);
    const pick = candidates[safeIndex];
    if (!pick) {
      throw new QuestionPoolExhaustedError(this.pool.length);
    }

    return {
      groupQuestionId: pick.id,
      impostorQuestionId: pick.id,
      category: pick.category
    };
  }
}
