[English](https://github.com/SlyQFS/wallpaper-mist-plasma6/blob/main/README.md) | **Русский**

<p align="center">
  <img src="assets/wallpaper-mist.svg" width="180" alt="Wallpaper Mist">
</p>

<h1 align="center">Wallpaper Mist</h1>

<p align="center"><strong>GLSL шейдер для ваших обоев!</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/KDE-Plasma%206-1d99f3?style=flat&logo=kde&logoColor=white" alt="KDE: Plasma 6">
  <img src="https://img.shields.io/badge/Qt-6-41cd52?style=flat&logo=qt&logoColor=white" alt="Qt: 6">
  <img src="https://img.shields.io/badge/plugin-1.0.0-6e7681?style=flat" alt="plugin: 1.0.0">
  <img src="https://img.shields.io/badge/license-GPL--3.0-2e8b57?style=flat" alt="license: GPL 3.0">
</p>

**Wallpaper Mist** превращает обычный арт в красоту, добавляя особые эффекты, градиенты. Помимо этого, в зависимости от пресета (их 3), в шейдере присутсвуют анимации: параллакс, размытие при открытом окне (сопровождается анимацией размытия), проявление обоев при полном переходе на рабочий стол (при сокрытии других окон)

## Возможности

- Три режима: Classic Waves, Cinematic Living и Ambient Mist.
- Автоподбор основного цвета
- Выбор палитры анимаций: Lavender & Ice-Blue, Aurora, Sunset.
- Блюр при фокусе окна с плавным переходом и остановкой таймера анимации.

## Скриншоты

Classic Waves и Cinematic Living на одинаковых обоях. Все три режима поддерживают Active Blur.

<details>
<summary><strong>Classic Waves</strong></summary>

Базовый эффект с анимированными световыми волнами.

<p align="center">
  <img src="https://raw.githubusercontent.com/SlyQFS/wallpaper-mist-plasma6/main/assets/preview-classic.gif" width="600" alt="Classic Waves">
</p>

</details>

<details>
<summary><strong>Cinematic Living</strong></summary>

Световые волны, параллакс от мыши, преломление света и частицы боке.

<p align="center">
  <img src="https://raw.githubusercontent.com/SlyQFS/wallpaper-mist-plasma6/main/assets/preview.gif" width="600" alt="Cinematic Living">
</p>

</details>

**Ambient Mist:** мягкие переливы световой дымки, параллакс и светящиеся частицы.

*Обои: [Hanabi](https://github.com/KDE/breeze/tree/v6.8.4/wallpapers/Next), автор Krystian Zajdel ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). Анимированные демонстрации распространяются на условиях CC BY-SA 4.0.*

## Установка

Для установки обязательна KDE Plasma 6.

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
