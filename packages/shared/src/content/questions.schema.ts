import { z } from 'zod';
import { ALL_CATEGORIES, SUPPORTED_LOCALES } from '../constants';
import type { QuestionCategory } from '../types';

const categoryValues = [...ALL_CATEGORIES] as const satisfies readonly QuestionCategory[];
export const questionCategorySchema = z.enum(categoryValues);

/** Per-locale text for a question pair: the group question and the impostor's. */
export const questionTranslationSchema = z.object({
  group_question: z.string().min(1).max(100),
  impostor_question: z.string().min(1).max(100)
});

/**
 * Per-locale translations object. Every entry in `SUPPORTED_LOCALES` must be
 * present; the seed JSON is validated against this at server boot. Adding a
 * locale means adding both a key here and content for every existing pair.
 */
export const questionTranslationsSchema = z
  .object({
    'en-GB': questionTranslationSchema,
    'es-ES': questionTranslationSchema
  })
  .strict();

export const questionPairSchema = z.object({
  id: z
    .string()
    .min(1)
    .regex(/^q-\d{3,}$/, 'id must be of the form q-001'),
  category: questionCategorySchema,
  translations: questionTranslationsSchema
});

export const questionPoolSchema = z.array(questionPairSchema).superRefine((pairs, ctx) => {
  const seenIds = new Set<string>();
  const seenGroupByLocale: Record<string, Set<string>> = {};
  const seenImpostorByLocale: Record<string, Set<string>> = {};
  for (const locale of SUPPORTED_LOCALES) {
    seenGroupByLocale[locale] = new Set<string>();
    seenImpostorByLocale[locale] = new Set<string>();
  }

  pairs.forEach((pair, index) => {
    if (seenIds.has(pair.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `duplicate question id: ${pair.id}`,
        path: [index, 'id']
      });
    }
    seenIds.add(pair.id);

    for (const locale of SUPPORTED_LOCALES) {
      const t = pair.translations[locale];
      if (!t) continue;

      const groups = seenGroupByLocale[locale];
      if (groups && groups.has(t.group_question)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate group_question in ${locale}: ${t.group_question}`,
          path: [index, 'translations', locale, 'group_question']
        });
      }
      groups?.add(t.group_question);

      const impostors = seenImpostorByLocale[locale];
      if (impostors && impostors.has(t.impostor_question)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate impostor_question in ${locale}: ${t.impostor_question}`,
          path: [index, 'translations', locale, 'impostor_question']
        });
      }
      impostors?.add(t.impostor_question);

      if (t.group_question === t.impostor_question) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `group_question and impostor_question must differ in ${locale}`,
          path: [index, 'translations', locale, 'impostor_question']
        });
      }
    }
  });
});

export type QuestionTranslation = z.infer<typeof questionTranslationSchema>;
export type QuestionPair = z.infer<typeof questionPairSchema>;
export type QuestionPool = z.infer<typeof questionPoolSchema>;
