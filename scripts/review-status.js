'use strict';

/**
 * What the photo reviewers decided, per slug, for one state.
 *
 * Shared by upload-photos.js (which publishes approved photos) and
 * build-coverage.js (which shows them on the dashboard), so the two can never
 * disagree about what counts as approved.
 *
 * Review files are data/photos/<ST>-photo-review*.md, read in name order so a
 * later round supersedes an earlier one. Each is parsed by section: table rows
 * under a heading containing "flag" are flagged; the comma-separated list
 * under an "OK" heading is approved.
 *
 * Returns Map<slug, 'ok' | 'flagged'>.
 */

const fs = require('fs');
const path = require('path');

function reviewStatus(root, st) {
  const dir = path.join(root, 'data', 'photos');
  const status = new Map();
  if (!fs.existsSync(dir)) return status;
  const files = fs.readdirSync(dir).filter((f) => new RegExp(`^${st}-photo-review.*\\.md$`).test(f)).sort();
  for (const f of files) {
    const md = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const sec of md.split(/^##\s+/m).slice(1)) {
      const head = sec.split('\n', 1)[0].toLowerCase();
      const body = sec.slice(head.length);
      if (/flag/.test(head)) {
        for (const m of body.matchAll(/^\|\s*`?([a-z0-9][a-z0-9-]*)`?\s*\|/gm)) status.set(m[1], 'flagged');
      } else if (/^ok\b/.test(head)) {
        for (const s of body.split(/[\s,]+/).filter((x) => /^[a-z0-9][a-z0-9-]*$/.test(x))) status.set(s, 'ok');
      }
    }
  }
  return status;
}

module.exports = { reviewStatus };
