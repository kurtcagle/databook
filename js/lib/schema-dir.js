/**
 * Where the header shapes and profiles are. In a published package they are
 * copied into the package; in a copy of the repository they are one level up,
 * shared with the Python side.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const packaged = fileURLToPath(new URL('../schema', import.meta.url));

export const SCHEMA_DIR = existsSync(packaged)
  ? packaged
  : fileURLToPath(new URL('../../schema', import.meta.url));
