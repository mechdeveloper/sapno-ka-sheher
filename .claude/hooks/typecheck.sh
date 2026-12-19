#!/usr/bin/env bash
# TaskCompleted hook: block task completion while the project has type errors.
# Exit 0: nothing to check yet (no package.json or tsconfig.json) or typecheck passed.
# Exit 2: type errors; the first 20 lines go to stderr so the agent sees them.
cd "${CLAUDE_PROJECT_DIR:-$(pwd)}" || exit 0
[ -f package.json ] || exit 0
[ -f tsconfig.json ] || exit 0
out=$(npx tsc --noEmit 2>&1)
if [ $? -ne 0 ]; then
  echo "Typecheck failed (npx tsc --noEmit). Fix these before marking the task done. First errors:" >&2
  echo "$out" | head -20 >&2
  exit 2
fi
exit 0
