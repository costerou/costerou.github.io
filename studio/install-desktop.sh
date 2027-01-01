#!/usr/bin/env bash
set -euo pipefail
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
apps=$HOME/.local/share/applications
icons=$HOME/.local/share/icons/hicolor/scalable/apps
name=costerou-blog-studio
mkdir -p "$apps" "$icons"
cat > "$icons/$name.svg" <<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#37281f"/>
  <path fill="#f8f0e3" d="M9 15Q21 12 30 18V51Q21 45 9 48ZM55 15Q43 12 34 18V51Q43 45 55 48Z"/>
  <path fill="none" stroke="#a05739" stroke-width="3" d="M14 24L25 26M14 32L25 34M39 26L50 24M39 34L50 32"/>
</svg>
SVG
# Escape Exec field codes and quoted arguments across both desktop-entry parsing passes.
launcher=$(printf '%s' "$root/studio.sh" | sed 's/["`$\\]/\\&/g; s/\\/\\\\/g; s/%/%%/g')
cat > "$apps/$name.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Costerou Blog Studio
Comment=Write and publish blog posts
Exec="$launcher"
Icon=$name
Terminal=true
Categories=Utility;TextEditor;
DESKTOP
echo "Installed Costerou Blog Studio for $root"
