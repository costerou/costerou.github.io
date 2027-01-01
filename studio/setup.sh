#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export PATH="$PATH:$HOME/.local/bin:$HOME/.blood/bin"
for tool in git curl; do
  command -v "$tool" >/dev/null || { echo "Install $tool and rerun setup." >&2; exit 1; }
done

has_blood() {
  [[ $("$1" --version 2>/dev/null || true) == "blood 0.0.30 "* ]]
}
if ! has_blood blood; then
  export PATH="$HOME/.blood/bin:$PATH"
  if ! has_blood blood; then
    installer=$(mktemp)
    trap 'rm -f "$installer"' EXIT
    curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/v0.0.30/tools/install/install.sh -o "$installer"
    sh "$installer" --version 0.0.30
    has_blood blood || { echo 'Could not activate Blood 0.0.30.' >&2; exit 1; }
  fi
  mkdir -p "$HOME/.local/bin"
  if [[ ! -e $HOME/.local/bin/blood && ! -L $HOME/.local/bin/blood ]]; then
    ln -s "$HOME/.blood/bin/blood" "$HOME/.local/bin/blood"
  fi
fi
blood --version

missing=()
for tool in magick ffmpeg ffprobe; do
  command -v "$tool" >/dev/null || missing+=("$tool")
done
if ((${#missing[@]})); then
  echo "Optional media tools missing: ${missing[*]}. For uploads, install ImageMagick 7 and FFmpeg."
  cat <<'HINTS'
  Arch / Omarchy    sudo pacman -S --needed imagemagick ffmpeg
  Ubuntu / Debian   sudo apt install imagemagick ffmpeg
  Fedora            sudo dnf install ImageMagick ffmpeg-free
If your distribution only provides convert, install ImageMagick 7 for magick.
HINTS
fi
if ! git config --get user.name | grep -q '[^[:space:]]' ||
   ! git config --get user.email | grep -q '[^[:space:]]' ||
   ! git var GIT_AUTHOR_IDENT >/dev/null 2>&1; then
  echo 'Before publishing, set your identity in this checkout, for example:
  git config user.name "Your Name"
  git config user.email "you@example.com"'
fi
if ! command -v gh >/dev/null; then
  echo 'For HTTPS publishing, install GitHub CLI (gh), then run gh auth login and gh auth setup-git.'
elif ! gh auth status --hostname github.com >/dev/null 2>&1; then
  echo 'For HTTPS publishing, run gh auth login and gh auth setup-git.'
fi

mkdir -p .studio
verify_package() {
  blood pkg fetch
  blood --frozen check
  blood --frozen test
  blood --frozen build --dev "$@"
}
verify_package
(cd studio && verify_package -o ../.studio/server)
echo 'Setup complete. Start with ./studio.sh'
