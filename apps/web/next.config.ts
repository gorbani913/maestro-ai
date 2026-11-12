import type { NextConfig } from 'next';
const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // The application is a workspace package; standalone must include the root dependencies.
  outputFileTracingRoot: require('node:path').join(__dirname, '../..'),
};
export default config;
