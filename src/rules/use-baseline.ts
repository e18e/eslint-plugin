import {createRequire} from 'node:module';
import * as path from 'node:path';
import type {TSESLint} from '@typescript-eslint/utils';
import type * as BaselineDetector from 'baseline-detector';
import type * as TS from 'typescript';
import {tryGetTypedParserServices} from '../utils/typescript.js';

type MessageIds = 'unsupported';

type BaselineStatusAlias = 'widely-available' | 'newly-available';

type BaselineTarget = number | 'high' | 'low' | BaselineStatusAlias;

export interface UseBaselineOptions {
  target?: BaselineTarget;
}

function isWithinTarget(
  detector: typeof BaselineDetector,
  featureId: string,
  target: BaselineTarget
): boolean {
  const status = detector.baselineStatusOf(featureId);

  // Not in the Baseline data, so we can't judge it
  if (status === null) {
    return true;
  }

  if (typeof target === 'number') {
    const year = detector.yearOf(featureId);
    return year !== null && year <= target;
  }

  if (target === 'low' || target === 'newly-available') {
    return status !== false;
  }

  return status === 'high';
}

export const useBaseline: TSESLint.RuleModule<
  MessageIds,
  [UseBaselineOptions]
> = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow unguarded use of features newer than the configured Baseline target'
    },
    defaultOptions: [{}],
    schema: [
      {
        type: 'object',
        properties: {
          target: {
            description:
              'Baseline target: a year, "high"/"widely-available" or "low"/"newly-available". Omit to allow all features',
            oneOf: [
              {
                description: 'Baseline year',
                type: 'integer'
              },
              {
                description: 'Baseline status',
                type: 'string',
                enum: ['high', 'low', 'widely-available', 'newly-available']
              }
            ]
          }
        },
        additionalProperties: false
      }
    ],
    messages: {
      unsupported:
        '{{feature}} is not available in Baseline {{target}}; guard it with feature detection or provide a fallback'
    }
  },
  create(context) {
    const target = context.options[0]?.target;

    if (target === undefined) {
      return {};
    }

    const require = createRequire(path.join(context.cwd, 'package.json'));
    let detector: typeof BaselineDetector;

    try {
      detector = require('baseline-detector') as typeof BaselineDetector;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;

      if (code === 'MODULE_NOT_FOUND') {
        throw new Error(
          `The use-baseline rule requires the "baseline-detector" package. Please install it alongside this plugin.`,
          {cause: err}
        );
      }

      if (code === 'ERR_REQUIRE_ESM') {
        throw new Error(
          `The use-baseline rule requires a Node version that supports require(esm) (>=20.19.0 or >=22.12.0).`,
          {cause: err}
        );
      }

      throw err;
    }

    const services = tryGetTypedParserServices(context);
    const detectOptions: BaselineDetector.DetectSourceOptions = {
      fileName: context.filename
    };

    if (services) {
      let ts: typeof TS | undefined;

      try {
        ts = require('typescript') as typeof TS;
      } catch {
        // Can't load typescript, so detect without types
      }

      if (ts) {
        detectOptions.typescriptContext = {
          ts,
          program: services.program,
          checker: services.program.getTypeChecker()
        };
      }
    }

    const sourceCode = context.sourceCode;

    const check = (): void => {
      const featureMap = detector.detectFeaturesForSource(
        sourceCode.text,
        detectOptions
      );

      for (const features of featureMap.values()) {
        for (const feature of features) {
          if (isWithinTarget(detector, feature.id, target)) {
            continue;
          }

          for (const [start, end] of feature.ranges) {
            context.report({
              loc: {
                start: sourceCode.getLocFromIndex(start),
                end: sourceCode.getLocFromIndex(end)
              },
              messageId: 'unsupported',
              data: {
                feature: feature.id,
                target: String(target)
              }
            });
          }
        }
      }
    };

    return {
      Program: check,
      // The root node of a CSS file linted with `@eslint/css`
      StyleSheet: check
    };
  }
};
