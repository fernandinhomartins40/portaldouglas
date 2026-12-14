import { defineConfig } from 'vitest/config';
import { resolvePdNode } from '../../vitest.shared';

export default defineConfig({ ...resolvePdNode, test: { name: 'ia', environment: 'node' } });
