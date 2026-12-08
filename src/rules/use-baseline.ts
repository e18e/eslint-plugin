import type {TSESLint} from '@typescript-eslint/utils';

type MessageIds = never;

export interface UseBaselineOptions {
  target?: number | 'high' | 'low';
}

export const useBaseline: TSESLint.RuleModule<
  MessageIds,
  [UseBaselineOptions]
> = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow features newer than the configured Baseline target'
    },
    defaultOptions: [{}],
    schema: [
      {
        type: 'object',
        properties: {
          target: {
            description:
              'Baseline target: a year, "high" (widely available) or "low" (newly available). Omit to allow all features',
            oneOf: [
              {
                description: 'Baseline year',
                type: 'integer'
              },
              {
                description: 'Baseline status',
                type: 'string',
                enum: ['high', 'low']
              }
            ]
          }
        },
        additionalProperties: false
      }
    ],
    messages: {}
  },
  create() {
    return {};
  }
};
