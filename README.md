**English** | [Русский](https://github.com/SlyQFS/wallpaper-mist-plasma6/blob/main/README.ru.md)

<p align="center">
  <img src="assets/wallpaper-mist.svg" width="180" alt="Wallpaper Mist">
</p>

<h1 align="center">Wallpaper Mist</h1>

<p align="center"><strong>A GLSL shader for your wallpapers!</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/KDE-Plasma%206-1d99f3?style=flat&logo=kde&logoColor=white" alt="KDE: Plasma 6">
  <img src="https://img.shields.io/badge/Qt-6-41cd52?style=flat&logo=qt&logoColor=white" alt="Qt: 6">
  <img src="https://img.shields.io/badge/plugin-1.0.0-6e7681?style=flat" alt="plugin: 1.0.0">
  <img src="https://img.shields.io/badge/license-GPL--3.0-2e8b57?style=flat" alt="license: GPL 3.0">
</p>

**Wallpaper Mist** makes ordinary artwork look beautiful with special effects and gradients. Depending on the preset (there are three), the shader also includes animations: parallax, animated blur when a window is open, and a wallpaper reveal when you switch fully to the desktop (when other windows are hidden).

## Features

- Three effect modes: Classic Waves, Cinematic Living, and Ambient Mist.
- Automatic selection of the primary color
- Animation color palettes: Lavender & Ice-Blue, Aurora, Sunset.
- Blur on window focus with a smooth transition and a paused animation timer.

## Screenshots

Classic Waves and Cinematic Living on the same wallpaper. All three modes support Active Blur.

<details>
<summary><strong>Classic Waves</strong></summary>

Basic animated light waves.

<p align="center">
  <img src="https://raw.githubusercontent.com/SlyQFS/wallpaper-mist-plasma6/main/assets/preview-classic.gif" width="600" alt="Classic Waves">
</p>

</details>

<details>
<summary><strong>Cinematic Living</strong></summary>

Light waves, mouse parallax, prism reflections and bokeh particles.

<p align="center">
  <img src="https://raw.githubusercontent.com/SlyQFS/wallpaper-mist-plasma6/main/assets/preview.gif" width="600" alt="Cinematic Living">
</p>

</details>

**Ambient Mist:** soft, flowing light veils, gentle parallax and luminous particles.

*Wallpaper: [Hanabi](https://github.com/KDE/breeze/tree/v6.8.4/wallpapers/Next) by Krystian Zajdel ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). Animated adaptations are also licensed under CC BY-SA 4.0.*

## Installation

KDE Plasma 6 is required.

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
