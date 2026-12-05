import type {Linter, ESLint} from 'eslint';
import {modernization} from './modernization.js';
import {moduleReplacements} from './module-replacements.js';
import {performanceImprovements} from './performance-improvements.js';

// Modernization rules that only make sense if you already want to do that
// migration, so they stay out of `recommended`
const notRecommended = new Set(['e18e/prefer-array-fill']);

export const recommended = (plugin: ESLint.Plugin): Linter.Config => {
  const modernizationConfig = modernization(plugin);
  const moduleReplacementsConfig = moduleReplacements(plugin);
  const performanceImprovementsConfig = performanceImprovements(plugin);

  const modernizationRules = Object.fromEntries(
    Object.entries(modernizationConfig.rules ?? {}).filter(
      ([name]) => !notRecommended.has(name)
    )
  );

  return {
    plugins: {
      e18e: plugin
    },
    rules: {
      ...modernizationRules,
      ...moduleReplacementsConfig.rules,
      ...performanceImprovementsConfig.rules
    }
  };
};
