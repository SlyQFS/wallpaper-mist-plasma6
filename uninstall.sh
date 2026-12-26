#!/usr/bin/env bash
set -euo pipefail

echo "Removing Plasma 6 wallpaper plugin (local.wallpapermist)..."
kpackagetool6 -t Plasma/Wallpaper -r local.wallpapermist
rm -f -- "${XDG_DATA_HOME:-$HOME/.local/share}/locale/ru/LC_MESSAGES/plasma_wallpaper_local.wallpapermist.mo"

if systemctl --user is-active --quiet plasma-plasmashell 2>/dev/null; then
    echo "Restarting plasma-plasmashell..."
    systemctl --user restart plasma-plasmashell
fi

echo "Removed local.wallpapermist."
