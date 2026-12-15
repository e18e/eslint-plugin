import {createRequire} from 'node:module';
import * as path from 'node:path';
import type {TSESLint, TSESTree} from '@typescript-eslint/utils';
import type {MemberNode} from '@humanwhocodes/momoa';
import type {AST as JsonESTree} from 'jsonc-eslint-parser';
import type * as BaselineDetector from 'baseline-detector';
import type {BaselineStatus} from 'baseline-detector';
import type * as TS from 'typescript';
import {tryGetTypedParserServices} from '../utils/typescript.js';

type MessageIds =
  | 'unsupported'
  | 'configTargetTooNew'
  | 'configTargetTooNewFixed'
  | 'configTargetTooOld'
  | 'configTargetTooOldFixed';

// The config file an ECMAScript target was set in
type ConfigKind = 'tsconfig';

type BaselineTarget = number | 'widely available' | 'newly available';

export interface UseBaselineOptions {
  target?: BaselineTarget;
}

type Context = Readonly<TSESLint.RuleContext<MessageIds, [UseBaselineOptions]>>;

const tsconfigLikePath = /(^|[/\\])tsconfig(\.[^/\\]+)?\.json$/;

function isWithinTarget(
  status: BaselineStatus | null,
  year: number | null,
  target: BaselineTarget
): boolean {
  // Not in the Baseline data, so we can't judge it
  if (status === null) {
    return true;
  }

  if (status === false) {
    return false;
  }

  if (typeof target === 'number') {
    // A null year here means it predates Baseline (e.g. tsconfig `es5`)
    return year === null || year <= target;
  }

  return target === 'newly available' || status === 'high';
}

/**
 * Checks an ECMAScript target (e.g. `es2020`) set in a config file against
 * the Baseline target
 */
function checkConfigTarget(
  context: Context,
  detector: typeof BaselineDetector,
  target: BaselineTarget,
  config: ConfigKind,
  node: unknown,
  configTarget: string
): void {
  const status =
    detector.detectBaselineTargetForTSConfigTarget(configTarget)?.status ??
    null;
  const year = detector.detectBaselineYearForTSConfigTarget(configTarget);

  // Unknown target, so we can't judge it
  if (status === null) {
    return;
  }

  // The newest target within the Baseline target
  const suggestion =
    typeof target === 'number'
      ? detector.detectTSConfigTargetForBaselineYear(target)
      : detector.detectTSConfigTargetForBaselineStatus(
          target === 'widely available' ? 'high' : 'low'
        );

  if (suggestion === null || suggestion === configTarget.toLowerCase()) {
    return;
  }

  const data = {config, configTarget, target: String(target), suggestion};

  if (isWithinTarget(status, year, target)) {
    // es3/es5 predate Baseline so have no year to lower to, and an older
    // target of the same year (e.g. es2020 vs es2021) isn't lower
    const canLower =
      year !== null && (typeof target !== 'number' || year < target);

    context.report({
      node: node as TSESTree.Node,
      messageId: canLower ? 'configTargetTooOld' : 'configTargetTooOldFixed',
      data: {...data, baseline: year}
    });
    return;
  }

  // The Baseline target which would allow the config target, if any
  let baseline: number | string | null = null;

  if (status !== false) {
    baseline = typeof target === 'number' ? year : 'newly available';
  }

  context.report({
    node: node as TSESTree.Node,
    messageId:
      baseline === null ? 'configTargetTooNewFixed' : 'configTargetTooNew',
    data: {...data, baseline}
  });
}

/**
 * Creates a listener which checks `compilerOptions.target` of a tsconfig
 * against the Baseline target
 */
function createTSConfigListener(
  context: Context,
  detector: typeof BaselineDetector,
  target: BaselineTarget
): TSESLint.RuleListener {
  return {
    // Support for `@eslint/json`
    'Document > Object > Member': (node: unknown) => {
      const member = node as MemberNode;

      if (
        member.name.type !== 'String' ||
        member.name.value !== 'compilerOptions' ||
        member.value.type !== 'Object'
      ) {
        return;
      }

      for (const option of member.value.members) {
        if (
          option.name.type === 'String' &&
          option.name.value === 'target' &&
          option.value.type === 'String'
        ) {
          checkConfigTarget(
            context,
            detector,
            target,
            'tsconfig',
            option.value,
            option.value.value
          );
        }
      }
    },
    // Support for `jsonc-eslint-parser`
    'Program > JSONExpressionStatement > JSONObjectExpression > JSONProperty': (
      astNode: unknown
    ) => {
      const node = astNode as JsonESTree.JSONProperty;

      if (
        node.key.type !== 'JSONLiteral' ||
        node.key.value !== 'compilerOptions' ||
        node.value.type !== 'JSONObjectExpression'
      ) {
        return;
      }

      for (const prop of node.value.properties) {
        if (
          prop.key.type === 'JSONLiteral' &&
          prop.key.value === 'target' &&
          prop.value.type === 'JSONLiteral' &&
          typeof prop.value.value === 'string'
        ) {
          checkConfigTarget(
            context,
            detector,
            target,
            'tsconfig',
            prop.value,
            prop.value.value
          );
        }
      }
    }
  };
}

export const useBaseline: TSESLint.RuleModule<
  MessageIds,
  [UseBaselineOptions]
> = {
  meta: {
    type: 'problem',
    docs: {
      description:
        "Disallow unguarded features and bundler targets that don't match the configured Baseline target"
    },
    defaultOptions: [{}],
    schema: [
      {
        type: 'object',
        properties: {
          target: {
            description:
              'Baseline target: a year, "widely available" or "newly available". Omit to allow all features',
            oneOf: [
              {
                description: 'Baseline year',
                type: 'integer'
              },
              {
                description: 'Baseline status',
                type: 'string',
                enum: ['widely available', 'newly available']
              }
            ]
          }
        },
        additionalProperties: false
      }
    ],
    messages: {
      unsupported:
        '{{feature}} is not available in Baseline {{target}}; guard it with feature detection or provide a fallback',
      configTargetTooNew:
        '{{config}} target "{{configTarget}}" is not available in Baseline {{target}}; use "{{suggestion}}" or raise the Baseline target to {{baseline}}',
      configTargetTooNewFixed:
        '{{config}} target "{{configTarget}}" is not available in Baseline {{target}}; use "{{suggestion}}"',
      configTargetTooOld:
        '{{config}} target "{{configTarget}}" is older than Baseline {{target}} allows; raise it to "{{suggestion}}" or lower the Baseline target to {{baseline}}',
      configTargetTooOldFixed:
        '{{config}} target "{{configTarget}}" is older than Baseline {{target}} allows; raise it to "{{suggestion}}"'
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

    if (tsconfigLikePath.test(context.filename)) {
      return createTSConfigListener(context, detector, target);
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
          if (
            isWithinTarget(
              detector.baselineStatusOf(feature.id),
              detector.yearOf(feature.id),
              target
            )
          ) {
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
