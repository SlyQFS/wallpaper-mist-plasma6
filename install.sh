#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_DIR="${SCRIPT_DIR}/wallpaper-plugin"
SHADER_DIR="${PLUGIN_DIR}/contents/ui/shaders"

# 1. Recompile QSB shader if Qt6 qsb is available
QSB_BIN=""
for candidate in "$(command -v qsb 2>/dev/null || true)" /usr/lib/qt6/bin/qsb /usr/lib64/qt6/bin/qsb /usr/libexec/qt6/qsb; do
    if [[ -n "$candidate" && -x "$candidate" ]]; then
        QSB_BIN="$candidate"
        break
    fi
done

if [[ -n "$QSB_BIN" ]]; then
    echo "Compiling GLSL shader with ${QSB_BIN}..."
    # Keep the bundled pack readable by earlier Qt 6 versions.
    compat=()
    if [[ $("$QSB_BIN" --help) == *--qsbversion* ]]; then
        compat=(--qsbversion 64)
    fi
    for src in "$SHADER_DIR"/*.frag; do
        "$QSB_BIN" "${compat[@]}" --glsl "100 es,120,150" --hlsl 50 --msl 12 -o "$src.qsb" "$src"
    done
else
    echo "Warning: Qt6 'qsb' not found; using precompiled shaders"
fi

# 2. Install or upgrade Plasma 6 Wallpaper package (user-local, no sudo)
echo "Installing Plasma 6 wallpaper plugin..."
if kpackagetool6 -t Plasma/Wallpaper -u "$PLUGIN_DIR" 2>/dev/null; then
    echo "Upgraded existing local.wallpapermist installation."
else
    kpackagetool6 -t Plasma/Wallpaper -i "$PLUGIN_DIR"
    echo "Installed local.wallpapermist."
fi

# Make the catalog available in the settings dialog before the wallpaper is activated.
locale_dest="${XDG_DATA_HOME:-$HOME/.local/share}/locale/ru/LC_MESSAGES/plasma_wallpaper_local.wallpapermist.mo"
install -Dm644 "$PLUGIN_DIR/contents/locale/ru/LC_MESSAGES/plasma_wallpaper_local.wallpapermist.mo" "$locale_dest"

# 3. Restart plasmashell to reload QML/QSB
if systemctl --user is-active --quiet plasma-plasmashell 2>/dev/null; then
    echo "Restarting plasma-plasmashell..."
    systemctl --user restart plasma-plasmashell
fi

echo "Done! Right-click desktop -> Configure Desktop and Wallpaper -> Wallpaper Mist (Animated + Blur)."
