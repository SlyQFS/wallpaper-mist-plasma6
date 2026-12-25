#pragma once

#include <KCModule>

#include "ui_wallpapermist_config.h"

namespace KWin
{

class WallpaperMistEffectConfig : public KCModule
{
    Q_OBJECT

public:
    explicit WallpaperMistEffectConfig(QObject *parent, const KPluginMetaData &data);
    ~WallpaperMistEffectConfig() override = default;

public Q_SLOTS:
    void save() override;

private:
    Ui::WallpaperMistConfigUi ui;
};

} // namespace KWin
