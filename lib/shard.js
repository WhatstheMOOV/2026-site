'use strict';

/**
 * Which slug shard holds a slug.
 *
 * 64 shards keeps each one around 100KB, so resolving a slug parses ~1/64th of
 * the national index instead of all of it. The hash has to stay stable: change
 * it and every committed shard has to be rebuilt in the same commit, or lookups
 * start missing records that are sitting right there on disk.
 */

const SHARD_COUNT = 64;

/** FNV-1a, 32-bit. Small, fast, no dependencies, and identical in every runtime. */
function shardFor(slug) {
  let h = 0x811c9dc5;
  const s = String(slug);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % SHARD_COUNT;
}

/** "07" — the committed filename for a slug's shard. */
function shardName(slug) {
  return String(shardFor(slug)).padStart(2, '0');
}

module.exports = { SHARD_COUNT, shardFor, shardName };
