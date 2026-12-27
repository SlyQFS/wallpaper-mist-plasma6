**English** | [Русский](https://github.com/SlyQFS/wallpaper-mist-plasma6/blob/main/README.ru.md)

<p align="center">
  <img src="assets/wallpaper-mist.svg" width="180" alt="Wallpaper Mist">
</p>

<h1 align="center">Wallpaper Mist</h1>

<p align="center"><strong>A GLSL shader for your wallpapers!</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/KDE-Plasma%206-1d99f3?style=flat&logo=kde&logoColor=white" alt="KDE: Plasma 6">
  <img src="https://img.shields.io/badge/Qt-6-41cd52?style=flat&logo=qt&logoColor=white" alt="Qt: 6">
  <img src="https://img.shields.io/badge/plugin-1.2.0-6e7681?style=flat" alt="plugin: 1.2.0">
  <img src="https://img.shields.io/badge/license-GPL--3.0-2e8b57?style=flat" alt="license: GPL 3.0">
</p>

**Wallpaper Mist** makes ordinary artwork look beautiful with special effects and gradients. Depending on the preset, the shader also includes animations: parallax, animated blur when a window is open, and a wallpaper reveal when you switch fully to the desktop (when other windows are hidden).

## Features

- Four effect modes: Classic Waves, Cinematic Living, Ambient Mist, and Nacre.
- Automatic selection of the primary color
- Animation color palettes: Lavender & Ice-Blue, Aurora, Sunset.
- With a regular window in focus, the blurred wallpaper keeps moving. Classic Waves traces contours, Cinematic Living adds light rays and bokeh, Ambient Mist drifts in layers and Nacre shifts between pearlescent hues. A visible maximized or fullscreen window pauses the wallpaper on that screen, even when a dialog takes focus.
- Cached contour maps reduce repeated GPU work. At the default animation speed, Adaptive FPS uses up to 30 FPS on the idle desktop and 24 FPS for blurred wallpapers, returning to the selected rate during mouse parallax. It can be disabled in settings.

## Previews

All four modes use the same Hanabi wallpaper and support Active Blur.

<details>
<summary><strong>Classic Waves</strong></summary>

Basic animated light waves.

<p align="center">
  <img src="assets/preview-classic.gif" width="600" alt="Classic Waves">
</p>

</details>

<details>
<summary><strong>Cinematic Living</strong></summary>

Light waves, mouse parallax, prism reflections and bokeh particles.

<p align="center">
  <img src="assets/preview.gif" width="600" alt="Cinematic Living">
</p>

</details>

<details>
<summary><strong>Ambient Mist</strong></summary>

Soft veils of light drift along the contours of the artwork. As the pointer moves, nearby particles shift farther than distant ones.

<p align="center">
  <img src="assets/preview-ambient.gif" width="600" alt="Ambient Mist">
</p>

</details>

<details>
<summary><strong>Nacre</strong></summary>

Move the pointer across the desktop to tilt a pearlescent reflection. Fine details catch the light in turn. The reflection keeps drifting when the pointer stops.

<p align="center">
  <img src="assets/preview-nacre.gif" width="600" alt="Nacre">
</p>

</details>

*Wallpaper: [Hanabi](https://github.com/KDE/breeze/tree/v6.8.4/wallpapers/Next) by Krystian Zajdel ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). Animated adaptations are also licensed under CC BY-SA 4.0.*

## Installation

Requires KDE Plasma 6 with QtQuick.Effects. The Qt Quick software renderer displays a static wallpaper with the animation timer stopped.

Tested on Plasma 6.8.4 with Qt 6.12.1. Animation tests passed on Wayland (OpenGL and Vulkan) and XWayland (OpenGL).

```bash
git clone https://github.com/SlyQFS/wallpaper-mist-plasma6.git
cd wallpaper-mist-plasma6
chmod +x install.sh uninstall.sh
./install.sh
```

## Uninstall

```bash
./uninstall.sh
```

## License

[GPL 3.0](LICENSE)
