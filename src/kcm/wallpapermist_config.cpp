#include "wallpapermist_config.h"

#include "wallpapermistconfig.h"

#include <KConfigGroup>
#include <KPluginFactory>
#include <KSharedConfig>
#include <QDBusConnection>
#include <QDBusInterface>

K_PLUGIN_CLASS(KWin::WallpaperMistEffectConfig)

namespace KWin
{

WallpaperMistEffectConfig::WallpaperMistEffectConfig(QObject *parent, const KPluginMetaData &data)
    : KCModule(parent, data)
{
    ui.setupUi(widget());

    addConfig(WallpaperMistConfig::self(), widget());

    load();
}

void WallpaperMistEffectConfig::save()
{
    KCModule::save();

    QDBusInterface interface(QStringLiteral("org.kde.KWin"),
                             QStringLiteral("/Effects"),
                             QStringLiteral("org.kde.kwin.Effects"),
                             QDBusConnection::sessionBus());
    if (interface.isValid()) {
        interface.asyncCall(QStringLiteral("reconfigureEffect"), QStringLiteral("wallpapermist"));
    }
}

} // namespace KWin

#include "wallpapermist_config.moc"
