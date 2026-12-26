import QtQuick
import QtQuick.Effects
import org.kde.plasma.plasmoid

WallpaperItem {
    id: root

    property real phase: 0.0
    property real cursorX: 0.5
    property real cursorY: 0.5
    property real cursorActive: 0.0
    property double lastTickMs: Date.now()

    // Exact proven active-window tracking from a2n.blur
    readonly property bool hasActiveWindow: tasksTracker.existsWindowActive
    property real blurTarget: (root.configuration.EnableActiveBlur && hasActiveWindow) ? 1.0 : 0.0
    property real blurProgress: blurTarget

    Behavior on blurProgress {
        NumberAnimation {
            duration: root.hasActiveWindow ? 480 : 560
            easing.type: Easing.InOutSine
        }
    }

    // Silky damped mouse parallax (no sudden jumps on fast mouse movement)
    Behavior on cursorX {
        NumberAnimation { duration: 480; easing.type: Easing.OutCubic }
    }
    Behavior on cursorY {
        NumberAnimation { duration: 480; easing.type: Easing.OutCubic }
    }
    Behavior on cursorActive {
        NumberAnimation { duration: 420; easing.type: Easing.OutCubic }
    }

    TasksModel {
        id: tasksTracker
    }

    // Non-blocking hover handler for gentle depth-parallax tilt on empty desktop
    HoverHandler {
        enabled: root.blurProgress < 1.0
        id: desktopHover
        acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
        onPointChanged: {
            if (root.width > 1 && root.height > 1) {
                root.cursorX = point.position.x / root.width
                root.cursorY = point.position.y / root.height
                root.cursorActive = 1.0
            }
        }
        onHoveredChanged: {
            if (!hovered) {
                root.cursorX = 0.5
                root.cursorY = 0.5
                root.cursorActive = 0.0
            }
        }
    }

    // Real-dt animation timer (zero timer-drift micro-stutter; 0% GPU behind active windows)
    Timer {
        id: animTimer
        interval: Math.max(16, Math.round(1000 / Math.max(10, root.configuration.TargetFps)))
        repeat: true
        running: !(root.configuration.EnableActiveBlur && root.hasActiveWindow && root.blurProgress >= 0.999)
        onRunningChanged: {
            if (running) {
                root.lastTickMs = Date.now()
            }
        }
        onTriggered: {
            const now = Date.now()
            const dt = Math.min(0.15, Math.max(0.0, (now - root.lastTickMs) * 0.001))
            root.lastTickMs = now
            const speed = Math.max(0.05, root.configuration.AnimationSpeed / 100.0)
            const slowFactor = Math.max(0.0, 1.0 - root.blurProgress)
            root.phase = (root.phase + dt * speed * 0.14 * slowFactor) % 1.0
        }
    }

    Image {
        id: wallpaperImage
        anchors.fill: parent
        source: root.configuration.Image
        fillMode: Image.PreserveAspectCrop
        smooth: true
        mipmap: true
        asynchronous: false
        cache: true
        visible: true

        onStatusChanged: {
            if (status === Image.Ready) {
                wpSource.scheduleUpdate()
                lowResSource.scheduleUpdate()
            }
        }
        onWidthChanged: {
            wpSource.scheduleUpdate()
            lowResSource.scheduleUpdate()
        }
        onHeightChanged: {
            wpSource.scheduleUpdate()
            lowResSource.scheduleUpdate()
        }
    }

    ShaderEffectSource {
        id: wpSource
        anchors.fill: parent
        sourceItem: wallpaperImage
        hideSource: true
        live: false
        smooth: true
        visible: false
    }

    // Baked 64x36 low-res texture (rendered ONCE on load/resize -> 9 KB VRAM, zero mipmap bugs!)
    ShaderEffectSource {
        id: lowResSource
        sourceItem: wallpaperImage
        textureSize: Qt.size(64, 36)
        hideSource: false
        live: false
        smooth: true
        visible: false
    }

    // Main visible animated shader layer with clean, bright MultiEffect Active Blur
    ShaderEffect {
        id: livingShader
        anchors.fill: parent
        visible: true

        property variant u_source: wpSource
        property variant u_lowRes: lowResSource
        property real u_phase: root.phase
        property real u_aspect: width / Math.max(1, height)
        property real u_waveOpacity: root.configuration.WaveOpacity / 100.0
        property real u_flowStrength: root.configuration.FlowStrength / 100.0
        property real u_renderMode: root.configuration.RenderMode
        property real u_preset: root.configuration.PalettePreset
        property real u_enableMotes: root.configuration.EnableMotes ? 1.0 : 0.0
        property real u_matteFactor: root.blurProgress
        property real u_matteOpacity: root.configuration.MatteOpacity / 100.0
        property vector2d u_cursor: Qt.vector2d(root.cursorX, root.cursorY)
        property real u_cursorActive: root.cursorActive

        fragmentShader: Qt.resolvedUrl("shaders/living.frag.qsb")

        layer.enabled: root.blurProgress > 0.0 && root.configuration.BlurAmount > 0
        layer.effect: MultiEffect {
            anchors.fill: parent
            autoPaddingEnabled: false
            blurEnabled: true
            blur: root.blurProgress * (root.configuration.BlurAmount / 100.0)
            blurMax: 64
            saturation: 0.16 * root.blurProgress
        }
    }
}
