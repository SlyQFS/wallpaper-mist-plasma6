# Wallpaper Mist — Animated Contour Waves & Active Blur for KDE Plasma 6

[![KDE Plasma 6](https://img.shields.io/badge/KDE-Plasma%206-1D99F3?logo=kde&logoColor=white)](https://kde.org/)
[![Qt 6](https://img.shields.io/badge/Qt-6-41CD52?logo=qt&logoColor=white)](https://www.qt.io/)
[![License: GPL-2.0-or-later](https://img.shields.io/badge/License-GPL--2.0--or--later-blue.svg)](LICENSE)

A lightweight **KDE Plasma 6 Wallpaper plugin** (`Plasma/Wallpaper`) that turns any static wallpaper into a living, breathing animated background using contour-guided light waves, subtle depth parallax, bokeh stardust motes, and built-in smooth **Active Blur** — while keeping GPU usage ultra-low (**< 1–2% GPU** on an empty desktop and **0% GPU** behind active windows).

![Wallpaper Mist Preview](assets/preview.gif)

---

## Features

- **Contour-Guided Living Waves:** Dual-harmonic light waves (`1×` primary ribbon + `2×` shimmering caustic ripple) follow the actual shapes and boundaries of your wallpaper using a one-time baked `64×36` structure map (`9 KB` VRAM, zero per-frame mipmap issues).
- **Organic Motion Without Artifacts:**
  - Single-sample smooth wave sway + depth-parallax breathing (zero double-exposure ghosting, zero swirling vortices in the center).
  - Subtle chromatic glass-prism sheen on bright wave crests & dual counter-drifting light rays.
  - Gentle damped depth-parallax tilt from the mouse cursor on an empty desktop.
  - Two-depth floating bokeh & stardust motes.
- **Deep Black Protection:** `shadowProtect` uses crisp per-pixel luminance so dark pupils, lineart, and shadows stay rich black instead of washing out under Screen blending.
- **Adaptive & Curated Palettes:**
  - **Auto (Wallpaper Colors):** Automatically extracts a luminous 4-stop palette from your wallpaper.
  - **Lavender & Ice-Blue:** Periwinkle → soft lavender → glacier light → sky blue.
  - **Aurora:** Sapphire → soft violet → ice cyan.
  - **Sunset:** Plum → rose → warm peach → lilac.
- **Built-in Smooth Active Blur:** Automatically detects active windows (`IsActive` via `TaskManager.TasksModel`), smoothly eases (`380ms InOutQuad`) into a clean, bright frosted `MultiEffect` blur, and pauses the animation timer (**0% GPU** while working in apps).
- **Native KDE Wallpaper Gallery:** Pick wallpapers in one click from KDE's standard thumbnail grid or add new images directly.

---

## Installation

### Requirements
- **KDE Plasma 6** (Wayland or X11)
- `kpackagetool6` (included with Plasma 6)
- Optional: Qt 6 `qsb` (`qt6-shadertools`) if you edit `living.frag` (a precompiled `living.frag.qsb` is included)

### Quick Install (No `sudo` required)
```bash
git clone https://github.com/<your-username>/wallpaper-mist-plasma6.git
cd wallpaper-mist-plasma6
chmod +x install.sh uninstall.sh
./install.sh
```

Then:
1. Right-click on your desktop → **Configure Desktop and Wallpaper**
2. Set **Wallpaper Type** to **Wallpaper Mist (Animated + Blur)**
3. Pick any wallpaper from the gallery and click **Apply**

### Uninstall
```bash
./uninstall.sh
```

---

## How Ultra-Low GPU Usage Is Achieved

1. **Baked Source Textures (`live: false`):** Both the full-resolution wallpaper (`wpSource`) and the `64×36` structure map (`lowResSource`) are rendered into GPU textures **once** on load or resize — never every frame.
2. **Zero-Seam Continuous Phase Math:** Waves use unit-circle vectors `(cos θ, sin θ)` and integer harmonic multiples (`1×`, `2×`) so looping is 100% seamless with zero visual jumps.
3. **Zero-GPU Freeze Behind Windows:** When an active window is focused and Active Blur finishes its `380ms` transition, the animation `Timer` stops completely (`running: false`) → **0% GPU usage**.

---

## Project Structure

```text
wallpaper-plugin/               # Main KDE Plasma 6 Wallpaper plugin
├── metadata.json
└── contents/
    ├── config/main.xml         # KConfigXT settings schema
    └── ui/
        ├── main.qml            # WallpaperItem, ShaderEffect, MultiEffect Active Blur
        ├── TasksModel.qml      # Active window detection (IsActive)
        ├── config.qml          # Settings UI + native KDE wallpaper gallery
        └── shaders/
            ├── living.frag     # GLSL 440 fragment shader source
            └── living.frag.qsb # Precompiled Qt 6 shader bundle
src/ & rust/                    # Experimental native KWin C++/Rust compositor effect
install.sh / uninstall.sh       # User-local install/uninstall helpers
```

---

## License

Licensed under the [GPL-2.0-or-later](LICENSE).
