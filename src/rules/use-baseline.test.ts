import {RuleTester} from 'eslint';
import {RuleTester as TSRuleTester} from '@typescript-eslint/rule-tester';
import {useBaseline} from './use-baseline.js';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const typedRuleTester = new TSRuleTester({
  languageOptions: {
    parserOptions: {
      projectService: {
        allowDefaultProject: ['*.ts'],
        defaultProject: './tsconfig.json'
      },
      tsconfigRootDir: rootDir
    }
  }
});
const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module'
  }
});

ruleTester.run('use-baseline (untyped)', useBaseline as never, {
  valid: [
    'const x = 1;',
    {code: 'const x = 1;', options: [{}]},
    {code: 'const x = 1;', options: [{target: 2023}]},
    {code: 'const x = 1;', options: [{target: 'high'}]},
    {code: 'const x = 1;', options: [{target: 'low'}]}
  ],
  invalid: []
});

typedRuleTester.run('use-baseline (typed)', useBaseline, {
  valid: [
    'const x: number = 1;',
    {code: 'const x: number = 1;', options: [{}]},
    {code: 'const x: number = 1;', options: [{target: 2023}]},
    {code: 'const x: number = 1;', options: [{target: 'high'}]},
    {code: 'const x: number = 1;', options: [{target: 'low'}]}
  ],
  invalid: []
});
