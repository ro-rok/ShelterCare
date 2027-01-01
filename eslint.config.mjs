import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': 'warn',
      '@next/next/no-img-element': 'warn',
      'prefer-const': 'warn',
      'react-hooks/exhaustive-deps': 'warn',
      // Next 16 enables this React Hooks v7 rule as an error. The existing
      // hydration/form-resync patterns are scheduled for the reserved frontend
      // overhaul, so keep Stage 2 compatibility warnings visible without blocking builds.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'deliverables/**',
    'demo/dist/**',
    'public/site-files/**',
  ]),
])

export default eslintConfig
