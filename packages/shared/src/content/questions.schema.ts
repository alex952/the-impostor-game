import { z } from 'zod';

export const questionCategorySchema = z.literal('random');

export const questionPairSchema = z.object({
  id: z
    .string()
    .min(1)
    .regex(/^q-\d{3,}$/, 'id must be of the form q-001'),
  category: questionCategorySchema,
  group_question: z.string().min(1).max(100),
  impostor_question: z.string().min(1).max(100)
});

export const questionPoolSchema = z.array(questionPairSchema).superRefine((pairs, ctx) => {
  const seenIds = new Set<string>();
  const seenGroup = new Set<string>();
  const seenImpostor = new Set<string>();
  pairs.forEach((pair, index) => {
    if (seenIds.has(pair.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `duplicate question id: ${pair.id}`,
        path: [index, 'id']
      });
    }
    seenIds.add(pair.id);

    if (seenGroup.has(pair.group_question)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `duplicate group_question: ${pair.group_question}`,
        path: [index, 'group_question']
      });
    }
    seenGroup.add(pair.group_question);

    if (seenImpostor.has(pair.impostor_question)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `duplicate impostor_question: ${pair.impostor_question}`,
        path: [index, 'impostor_question']
      });
    }
    seenImpostor.add(pair.impostor_question);

    if (pair.group_question === pair.impostor_question) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'group_question and impostor_question must differ',
        path: [index, 'impostor_question']
      });
    }
  });
});

export type QuestionCategory = z.infer<typeof questionCategorySchema>;
export type QuestionPair = z.infer<typeof questionPairSchema>;
export type QuestionPool = z.infer<typeof questionPoolSchema>;
