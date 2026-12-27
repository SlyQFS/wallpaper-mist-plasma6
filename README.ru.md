[English](https://github.com/SlyQFS/wallpaper-mist-plasma6/blob/main/README.md) | **Русский**

<p align="center">
  <img src="assets/wallpaper-mist.svg" width="180" alt="Wallpaper Mist">
</p>

<h1 align="center">Wallpaper Mist</h1>

<p align="center"><strong>GLSL шейдер для ваших обоев!</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/KDE-Plasma%206-1d99f3?style=flat&logo=kde&logoColor=white" alt="KDE: Plasma 6">
  <img src="https://img.shields.io/badge/Qt-6-41cd52?style=flat&logo=qt&logoColor=white" alt="Qt: 6">
  <img src="https://img.shields.io/badge/plugin-1.1.0-6e7681?style=flat" alt="plugin: 1.1.0">
  <img src="https://img.shields.io/badge/license-GPL--3.0-2e8b57?style=flat" alt="license: GPL 3.0">
</p>

**Wallpaper Mist** оживляет обои световыми волнами и градиентами. В зависимости от режима рисунок реагирует на движение мыши. При открытии окна обои плавно размываются, а при возвращении на рабочий стол снова становятся чёткими.

## Возможности

- Четыре режима: Classic Waves, Cinematic Living, Ambient Mist и Nacre.
- Автоподбор основного цвета
- Выбор палитры анимаций: Lavender & Ice-Blue, Aurora, Sunset.
- За обычным окном размытие остаётся живым. В классическом режиме по контурам бегут волны, в кинематографичном скользят лучи и боке, в «Мягкой дымке» движутся слои тумана, а в «Перламутре» меняется оттенок блика. Анимация на мониторе останавливается, пока на нём видно развёрнутое или полноэкранное окно, даже если фокус перешёл к диалогу.
- Кеширование контуров снижает повторную нагрузку на GPU. При стандартной скорости адаптивный FPS ограничивает частоту до 30 на свободном рабочем столе и до 24 при размытии, возвращая выбранную частоту при параллаксе. Можно отключить в настройках.

## Превью

Все четыре режима показаны на обоях Hanabi. Каждый поддерживает активное размытие.

<details>
<summary><strong>Classic Waves</strong></summary>

Базовый эффект с анимированными световыми волнами.

<p align="center">
  <img src="assets/preview-classic.gif" width="600" alt="Classic Waves">
</p>

</details>

<details>
<summary><strong>Cinematic Living</strong></summary>

Световые волны, параллакс от мыши, преломление света и частицы боке.

<p align="center">
  <img src="assets/preview.gif" width="600" alt="Cinematic Living">
</p>

</details>

<details>
<summary><strong>Мягкая дымка (Ambient Mist)</strong></summary>

Слои света медленно расходятся вдоль контуров рисунка. При движении мыши ближние частицы смещаются сильнее дальних.

<p align="center">
  <img src="assets/preview-ambient.gif" width="600" alt="Мягкая дымка (Ambient Mist)">
</p>

</details>

<details>
<summary><strong>Перламутр (Nacre)</strong></summary>

Проведите мышью от края до края рабочего стола. Блик меняет угол, по очереди подсвечивая детали рисунка. Когда мышь неподвижна, свет медленно движется сам.

<p align="center">
  <img src="assets/preview-nacre.gif" width="600" alt="Перламутр (Nacre)">
</p>

</details>

*Обои: [Hanabi](https://github.com/KDE/breeze/tree/v6.8.4/wallpapers/Next), автор Krystian Zajdel ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). Анимированные демонстрации распространяются на условиях CC BY-SA 4.0.*

## Установка

Требуется KDE Plasma 6 с модулем QtQuick.Effects. При программном рендеринге Qt Quick обои остаются статичными, а таймер анимации отключается.

Проверено на Plasma 6.8.4 и Qt 6.12.1. Тесты анимации прошли в Wayland (OpenGL и Vulkan) и XWayland (OpenGL).

```bash
git clone https://github.com/SlyQFS/wallpaper-mist-plasma6.git
cd wallpaper-mist-plasma6
chmod +x install.sh uninstall.sh
./install.sh
```

## Удаление

```bash
./uninstall.sh
```

## Лицензия

[GPL 3.0](LICENSE)
