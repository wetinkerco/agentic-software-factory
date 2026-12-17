#!/bin/sh
# Install agentic-software-factory into the repo you are standing in.
#
#   curl -fsSL https://raw.githubusercontent.com/wetinkerco/agentic-software-factory/main/install.sh | sh -s -- --with-factory
#
# Canonical content goes to .agents/. Vendor directories get relative symlinks back to it, so
# every artifact has exactly one source of truth. Run again to upgrade.

set -eu

REPO="wetinkerco/agentic-software-factory"
REF="main"
VENDOR="claude"
ROLES="reviewer planner implementer"
WITH_FACTORY=0
FORCE=0
CHECK=0
SRC=""
DEST=".agents"
TMP=""

RED=''
GREEN=''
YELLOW=''
DIM=''
OFF=''
if [ -t 1 ]; then
  RED=$(printf '\033[31m')
  GREEN=$(printf '\033[32m')
  YELLOW=$(printf '\033[33m')
  DIM=$(printf '\033[2m')
  OFF=$(printf '\033[0m')
fi

say() { printf '%s\n' "$*"; }
ok() { printf '%s✓%s %s\n' "$GREEN" "$OFF" "$*"; }
warn() { printf '%s!%s %s\n' "$YELLOW" "$OFF" "$*"; }
die() {
  printf '%s✗%s %s\n' "$RED" "$OFF" "$*" >&2
  exit 1
}

cleanup() {
  if [ -n "$TMP" ] && [ -d "$TMP" ]; then
    rm -rf "$TMP"
  fi
}
trap cleanup EXIT INT TERM

usage() {
  cat <<'EOF'
Usage: install.sh [options]

  --with-factory       also install .agents/factory/ scripts, factory skills, /factory command,
                       and starter AGENTS.md / ARCHITECTURE.md / factory.json / scenarios/
  --vendor <name>      claude | cursor | codex | none    (default: claude)
  --personas <list>    comma-separated subset of reviewer,planner,implementer
                       character names also work: holt,santiago,jake
  --ref <git-ref>      branch or tag to install          (default: main)
  --dest <dir>         canonical install directory       (default: .agents)
  --check              report drift against upstream and exit, changing nothing
  --force              overwrite local edits to installed upstream files
  -h, --help           show this help

Examples:
  install.sh --with-factory
  install.sh --with-factory --vendor cursor
  install.sh --personas reviewer,planner --vendor none
  install.sh --check --with-factory
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
  --with-factory)
    WITH_FACTORY=1
    shift
    ;;
  --vendor)
    VENDOR="${2:?--vendor needs a value}"
    shift 2
    ;;
  --personas)
    ROLES_RAW="${2:?--personas needs a value}"
    shift 2
    ROLES=$(printf '%s' "$ROLES_RAW" | tr ',' ' ')
    ;;
  --ref)
    REF="${2:?--ref needs a value}"
    shift 2
    ;;
  --dest)
    DEST="${2:?--dest needs a value}"
    shift 2
    ;;
  --check)
    CHECK=1
    shift
    ;;
  --force)
    FORCE=1
    shift
    ;;
  -h | --help)
    usage
    exit 0
    ;;
  *) die "unknown option: $1  (try --help)" ;;
  esac
done

case "$VENDOR" in
claude | cursor | codex | none) ;;
*) die "unknown vendor: $VENDOR  (claude, cursor, codex, or none)" ;;
esac

resolve_role() {
  case "$1" in
  reviewer | holt) echo "reviewer holt" ;;
  planner | santiago) echo "planner santiago" ;;
  implementer | jake) echo "implementer jake" ;;
  *) die "unknown persona: $1  (reviewer, planner, implementer)" ;;
  esac
}

for r in $ROLES; do resolve_role "$r" >/dev/null; done

if [ ! -d .git ] && ! git rev-parse --git-dir >/dev/null 2>&1; then
  warn "not inside a git repository; installing into $(pwd) anyway"
fi

# Locate source: script's parent dir, current dir, or GitHub tarball
SCRIPT_DIR=""
if [ -n "${0:-}" ] && [ -f "$0" ]; then
  SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
fi

if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/personas/reviewer.md" ] && [ -f "$SCRIPT_DIR/GUIDE.md" ]; then
  SRC="$SCRIPT_DIR"
  say "${DIM}using local checkout at $SRC${OFF}"
elif [ -f "personas/reviewer.md" ] && [ -f "GUIDE.md" ]; then
  SRC="."
  say "${DIM}using the local checkout as the source${OFF}"
else
  command -v curl >/dev/null 2>&1 || die "curl is required"
  command -v tar >/dev/null 2>&1 || die "tar is required"
  TMP=$(mktemp -d)
  say "${DIM}fetching $REPO@$REF${OFF}"
  curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$REF" -o "$TMP/src.tar.gz" ||
    die "could not download $REPO@$REF. Does that ref exist and is the repo pushed?"
  tar -xzf "$TMP/src.tar.gz" -C "$TMP" || die "could not extract the archive"
  SRC=$(find "$TMP" -maxdepth 1 -type d -name 'agentic-software-factory-*' | head -1)
  [ -n "$SRC" ] || die "unexpected archive layout"
fi

VERSION="0.0.0"
[ -f "$SRC/VERSION" ] && VERSION=$(cat "$SRC/VERSION")

CORE_SKILLS="clean-code commit-conventions mermaid-diagrams security-expert spec-driven-development ticket-writing"
FACTORY_SKILLS="beads harness-engineering scenario-verification"

manifest() {
  for r in $ROLES; do
    set -- $(resolve_role "$r")
    echo "personas/$1.md"
    echo "commands/$2.md"
  done
  for s in $CORE_SKILLS; do
    [ -d "$SRC/skills/$s" ] || continue
    find "$SRC/skills/$s" -type f -name '*.md' | sed "s|^$SRC/||"
  done
  echo "templates/profile.md"
  echo "templates/skill/SKILL.md"
  echo "templates/skill/references/canon.md"
  if [ "$WITH_FACTORY" -eq 1 ]; then
    echo "commands/factory.md"
    for s in $FACTORY_SKILLS; do
      [ -d "$SRC/skills/$s" ] || continue
      find "$SRC/skills/$s" -type f -name '*.md' | sed "s|^$SRC/||"
    done
    find "$SRC/factory" -type f -name '*.mjs' ! -name '*.test.mjs' | sed "s|^$SRC/||"
    echo "templates/factory.json"
    echo "templates/AGENTS.md"
    echo "templates/ARCHITECTURE.md"
    echo "templates/scenarios/smoke.scenario.json"
  fi
}

# ---------------------------------------------------------------- check mode

if [ "$CHECK" -eq 1 ]; then
  [ -d "$DEST" ] || die "no $DEST/ here; nothing to check"
  installed="unknown"
  [ -f "$DEST/.factory-version" ] && installed=$(cat "$DEST/.factory-version")
  [ "$installed" = "unknown" ] && [ -f "$DEST/.personas-version" ] && installed=$(cat "$DEST/.personas-version")
  say "installed: $installed    upstream: $VERSION"
  say ""
  drift=0
  missing=0
  for f in $(manifest); do
    if [ ! -f "$DEST/$f" ]; then
      printf '  %smissing%s  %s\n' "$YELLOW" "$OFF" "$f"
      missing=$((missing + 1))
    elif ! cmp -s "$SRC/$f" "$DEST/$f"; then
      printf '  %sdiffers%s  %s\n' "$YELLOW" "$OFF" "$f"
      drift=$((drift + 1))
    fi
  done
  say ""
  if [ "$drift" -eq 0 ] && [ "$missing" -eq 0 ]; then
    ok "in sync with $VERSION"
  else
    say "$drift changed locally, $missing missing."
    say "${DIM}re-run without --check to install; add --force to overwrite local edits${OFF}"
  fi
  exit 0
fi

# ---------------------------------------------------------------- install

say "installing agentic-software-factory $VERSION into $DEST/"
say ""

copied=0
skipped=0
for f in $(manifest); do
  target="$DEST/$f"
  mkdir -p "$(dirname "$target")"
  if [ -f "$target" ] && [ "$FORCE" -eq 0 ] && ! cmp -s "$SRC/$f" "$target"; then
    warn "kept your version of $f  ${DIM}(--force to overwrite)${OFF}"
    skipped=$((skipped + 1))
    continue
  fi
  cp "$SRC/$f" "$target"
  copied=$((copied + 1))
done
ok "$copied files written${skipped:+, $skipped kept}"

printf '%s\n' "$VERSION" >"$DEST/.personas-version"
printf '%s\n' "$VERSION" >"$DEST/.factory-version"

# ---------------------------------------------------------------- vendor links

link_into() {
  vdir="$1"
  mkdir -p "$vdir/agents" "$vdir/commands" "$vdir/skills"
  up="../.."
  for r in $ROLES; do
    set -- $(resolve_role "$r")
    ln -sfn "$up/$DEST/personas/$1.md" "$vdir/agents/$1.md"
    ln -sfn "$up/$DEST/commands/$2.md" "$vdir/commands/$2.md"
  done
  if [ "$WITH_FACTORY" -eq 1 ] && [ -f "$DEST/commands/factory.md" ]; then
    ln -sfn "$up/$DEST/commands/factory.md" "$vdir/commands/factory.md"
  fi
  for s in "$DEST"/skills/*/; do
    [ -d "$s" ] || continue
    name=$(basename "$s")
    ln -sfn "$up/$DEST/skills/$name" "$vdir/skills/$name"
  done
  ok "linked $vdir/ -> $DEST/"
}

case "$VENDOR" in
claude) link_into ".claude" ;;
cursor) link_into ".cursor" ;;
codex)
  mkdir -p ".codex"
  ln -sfn "../$DEST/skills" ".codex/skills"
  ok "linked .codex/skills -> $DEST/skills"
  ;;
none) say "${DIM}no vendor directory requested${OFF}" ;;
esac

# ---------------------------------------------------------------- starter config & docs

seed_if_missing() {
  src_file="$1"
  dest_file="$2"
  label="$3"
  if [ -f "$dest_file" ]; then
    ok "$dest_file already exists, kept as is"
  else
    mkdir -p "$(dirname "$dest_file")"
    cp "$src_file" "$dest_file"
    warn "wrote $dest_file from template ($label)"
  fi
}

say ""
seed_if_missing "$SRC/templates/profile.md" "$DEST/profile.md" "fill in your gates & hazards"
if [ "$WITH_FACTORY" -eq 1 ]; then
  seed_if_missing "$SRC/templates/factory.json" "$DEST/factory.json" "configure hazard & boundary rules"
  seed_if_missing "$SRC/templates/AGENTS.md" "AGENTS.md" "house rules"
  seed_if_missing "$SRC/templates/ARCHITECTURE.md" "ARCHITECTURE.md" "one-page architecture map"
  if [ ! -d "scenarios" ]; then
    mkdir -p "scenarios"
    cp "$SRC/templates/scenarios/smoke.scenario.json" "scenarios/smoke.scenario.json"
    warn "wrote starter scenarios/smoke.scenario.json"
  else
    ok "scenarios/ already exists, kept as is"
  fi
fi

cat <<EOF

${GREEN}Done.${OFF} Next steps:

  1. Review $DEST/profile.md (gates, lenses, hazards).
EOF
if [ "$WITH_FACTORY" -eq 1 ]; then
  cat <<EOF
  2. Configure $DEST/factory.json and ARCHITECTURE.md.
  3. Run:
       node $DEST/factory/spec-index.mjs --write
       node $DEST/factory/harness-check.mjs
       node $DEST/factory/scenario-runner.mjs
       node $DEST/factory/loop.mjs --dry-run
EOF
fi
cat <<EOF

Commands:  /santiago  ·  /jake  ·  /holt${WITH_FACTORY:+  ·  /factory}
Guides:    GUIDE.md & FACTORY.md in https://github.com/$REPO
EOF
