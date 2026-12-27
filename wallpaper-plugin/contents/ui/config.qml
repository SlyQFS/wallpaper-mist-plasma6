import QtQuick
import QtQuick.Controls as QQC2
import QtQuick.Dialogs
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM
import org.kde.plasma.wallpapers.image as PlasmaWallpaper

ColumnLayout {
    id: configRoot

    property var configDialog
    property var wallpaperConfiguration
    property var parentLayout

    property string cfg_Image: ""
    property int cfg_RenderMode: 1
    property int cfg_PalettePreset: 0
    property int cfg_WaveOpacity: 62
    property int cfg_FlowStrength: 45
    property int cfg_AnimationSpeed: 24
    property int cfg_TargetFps: 60
    property bool cfg_AdaptiveFps: true
    property bool cfg_EnableActiveBlur: true
    property int cfg_BlurAmount: 72
    property int cfg_MatteOpacity: 24
    property bool cfg_EnableMotes: true

    signal configurationChanged()

    function saveConfig() {
        imageWallpaper.wallpaperModel.commitAddition()
        imageWallpaper.wallpaperModel.commitDeletion()
    }

    PlasmaWallpaper.ImageBackend {
        id: imageWallpaper
        renderingMode: PlasmaWallpaper.ImageBackend.SingleImage
        targetSize: Qt.size(Screen.width * Screen.devicePixelRatio, Screen.height * Screen.devicePixelRatio)
    }

    Kirigami.FormLayout {
        Layout.fillWidth: true

        QQC2.ComboBox {
            Kirigami.FormData.label: i18nd("plasma_wallpaper_local.wallpapermist", "Effect mode:")
            implicitContentWidthPolicy: QQC2.ComboBox.WidestText
            Layout.preferredWidth: Math.max(implicitWidth, Kirigami.Units.gridUnit * 12)
            model: [i18nd("plasma_wallpaper_local.wallpapermist", "Classic Waves"), i18nd("plasma_wallpaper_local.wallpapermist", "Cinematic Living"), i18nd("plasma_wallpaper_local.wallpapermist", "Ambient Mist"), i18nd("plasma_wallpaper_local.wallpapermist", "Nacre")]
            currentIndex: configRoot.cfg_RenderMode
            onActivated: (idx) => configRoot.cfg_RenderMode = idx
        }

        QQC2.ComboBox {
            Kirigami.FormData.label: i18nd("plasma_wallpaper_local.wallpapermist", "Palette preset:")
            implicitContentWidthPolicy: QQC2.ComboBox.WidestText
            Layout.preferredWidth: Math.max(implicitWidth, Kirigami.Units.gridUnit * 12)
            model: [i18nd("plasma_wallpaper_local.wallpapermist", "Auto (Wallpaper Colors)"), i18nd("plasma_wallpaper_local.wallpapermist", "Lavender & Ice-Blue"), i18nd("plasma_wallpaper_local.wallpapermist", "Aurora"), i18nd("plasma_wallpaper_local.wallpapermist", "Sunset")]
            currentIndex: configRoot.cfg_PalettePreset
            onActivated: (idx) => configRoot.cfg_PalettePreset = idx
        }

        QQC2.Slider {
            Kirigami.FormData.label: i18nd("plasma_wallpaper_local.wallpapermist", "Wave light intensity (%1%):", configRoot.cfg_WaveOpacity)
            from: 0; to: 100; stepSize: 1
            value: configRoot.cfg_WaveOpacity
            onMoved: configRoot.cfg_WaveOpacity = Math.round(value)
        }

        QQC2.Slider {
            Kirigami.FormData.label: i18nd("plasma_wallpaper_local.wallpapermist", "Flow strength (%1%):", configRoot.cfg_FlowStrength)
            from: 0; to: 100; stepSize: 1
            value: configRoot.cfg_FlowStrength
            onMoved: configRoot.cfg_FlowStrength = Math.round(value)
        }

        QQC2.Slider {
            Kirigami.FormData.label: i18nd("plasma_wallpaper_local.wallpapermist", "Animation speed (%1%):", configRoot.cfg_AnimationSpeed)
            from: 5; to: 100; stepSize: 1
            value: configRoot.cfg_AnimationSpeed
            onMoved: configRoot.cfg_AnimationSpeed = Math.round(value)
        }

        QQC2.Slider {
            Kirigami.FormData.label: i18nd("plasma_wallpaper_local.wallpapermist", "Target FPS (%1 fps):", configRoot.cfg_TargetFps)
            from: 10; to: 120; stepSize: 1
            value: configRoot.cfg_TargetFps
            onMoved: configRoot.cfg_TargetFps = Math.round(value)
        }

        QQC2.CheckBox {
            text: i18nd("plasma_wallpaper_local.wallpapermist", "Adaptive FPS (lower when idle)")
            checked: configRoot.cfg_AdaptiveFps
            onToggled: configRoot.cfg_AdaptiveFps = checked
        }

        RowLayout {
            Kirigami.FormData.label: i18nd("plasma_wallpaper_local.wallpapermist", "Options:")
            QQC2.CheckBox {
                text: i18nd("plasma_wallpaper_local.wallpapermist", "Bokeh motes")
                checked: configRoot.cfg_EnableMotes
                onToggled: configRoot.cfg_EnableMotes = checked
            }
            QQC2.CheckBox {
                text: i18nd("plasma_wallpaper_local.wallpapermist", "Active Blur")
                checked: configRoot.cfg_EnableActiveBlur
                onToggled: configRoot.cfg_EnableActiveBlur = checked
            }
        }

        RowLayout {
            Kirigami.FormData.label: i18nd("plasma_wallpaper_local.wallpapermist", "Blur (%1%) / Frost (%2%):", configRoot.cfg_BlurAmount, configRoot.cfg_MatteOpacity)
            visible: configRoot.cfg_EnableActiveBlur
            QQC2.Slider {
                Layout.fillWidth: true
                from: 10; to: 100; stepSize: 1
                value: configRoot.cfg_BlurAmount
                onMoved: configRoot.cfg_BlurAmount = Math.round(value)
            }
            QQC2.Slider {
                Layout.preferredWidth: 110
                from: 0; to: 60; stepSize: 1
                value: configRoot.cfg_MatteOpacity
                onMoved: configRoot.cfg_MatteOpacity = Math.round(value)
            }
        }
    }

    // Standard KDE Wallpaper Gallery Toolbar
    RowLayout {
        Layout.fillWidth: true
        Layout.topMargin: Kirigami.Units.smallSpacing

        QQC2.Label {
            text: i18nd("plasma_wallpaper_local.wallpapermist", "Wallpapers:")
            font.bold: true
        }
        Item { Layout.fillWidth: true }
        QQC2.Button {
            icon.name: "list-add"
            text: i18nd("plasma_wallpaper_local.wallpapermist", "Add Image...")
            onClicked: fileDialog.open()
        }
    }

    FileDialog {
        id: fileDialog
        title: i18nd("plasma_wallpaper_local.wallpapermist", "Add Wallpaper Image")
        nameFilters: [i18nd("plasma_wallpaper_local.wallpapermist", "Images (*.png *.jpg *.jpeg *.webp *.bmp)")]
        onAccepted: {
            const added = imageWallpaper.addUsersWallpaper(selectedFile)
            configRoot.cfg_Image = added.length > 0 ? added : selectedFile.toString()
            configRoot.configurationChanged()
        }
    }

    // Native KDE Wallpaper Thumbnail Grid
    KCM.GridView {
        id: wallpapersGrid
        Layout.fillWidth: true
        Layout.fillHeight: true
        Layout.minimumHeight: 240

        view.model: imageWallpaper.wallpaperModel
        view.currentIndex: {
            const idx = imageWallpaper.wallpaperModel.indexOf(configRoot.cfg_Image)
            return idx >= 0 ? idx : -1
        }

        view.delegate: KCM.GridDelegate {
            id: delegateItem
            text: model.display
            subtitle: model.author
            hoverEnabled: true

            actions: [
                Kirigami.Action {
                    icon.name: "document-open-folder"
                    tooltip: i18nd("plasma_wallpaper_local.wallpapermist", "Open Containing Folder")
                    onTriggered: imageWallpaper.wallpaperModel.openContainingFolder(index)
                },
                Kirigami.Action {
                    icon.name: "edit-delete-remove"
                    tooltip: i18nd("plasma_wallpaper_local.wallpapermist", "Remove Wallpaper")
                    visible: model.removable && !model.pendingDeletion
                    onTriggered: {
                        model.pendingDeletion = true
                        configRoot.configurationChanged()
                    }
                }
            ]

            thumbnail: Image {
                anchors.fill: parent
                source: model.preview ? model.preview : model.path
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
                cache: true
                sourceSize: Qt.size(280, 180)
            }

            onClicked: {
                configRoot.cfg_Image = model.path ? model.path : model.source
                wallpapersGrid.view.currentIndex = index
                configRoot.configurationChanged()
            }
        }
    }
}
