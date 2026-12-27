import QtQuick
import QtQuick.Effects
import org.kde.plasma.plasmoid

WallpaperItem {
    id: root

    property real phase: 0.0
    property real cursorX: 0.5
    property real cursorY: 0.5
    property real cursorTargetX: 0.5
    property real cursorTargetY: 0.5
    property real cursorVelocityX: 0.0
    property real cursorVelocityY: 0.0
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

    onBlurTargetChanged: if (blurTarget > 0.0) centerCursor()

    function edgeCoordinate(value, extent, margin) {
        return Math.max(0.0, Math.min(1.0, (value - margin) / (extent - 2.0 * margin)))
    }

    function trackCursor(position) {
        if (width <= 1 || height <= 1) {
            return
        }
        const marginX = Math.min(24.0, width * 0.05)
        const marginY = Math.min(24.0, height * 0.05)
        // The last few pixels are a stable endpoint even when KWin warps the pointer.
        cursorTargetX = edgeCoordinate(position.x, width, marginX)
        cursorTargetY = edgeCoordinate(position.y, height, marginY)
    }

    function centerCursor() {
        cursorTargetX = 0.5
        cursorTargetY = 0.5
    }

    function leaveCursor() {
        // Desktop icons, panels and screen edges may intercept hover even when the mouse has not moved.
        // Keep the last position until a real pointer event or an active-window transition.
        if (blurTarget > 0.0 || configuration.RenderMode <= 0) {
            centerCursor()
        }
    }

    function boundedVelocity(velocity, distance, omega) {
        const limit = omega * distance
        return Math.max(Math.min(0.0, limit), Math.min(Math.max(0.0, limit), velocity))
    }

    // Critical damping with a monotonic approach: a late target change cannot cause a rebound.
    function advanceCursor(dt) {
        if (dt <= 0.0 || (cursorX === cursorTargetX && cursorY === cursorTargetY
                          && cursorVelocityX === 0.0 && cursorVelocityY === 0.0)) {
            return
        }
        const omega = 22.0
        const decay = Math.exp(-omega * dt)
        const dx = cursorX - cursorTargetX
        const dy = cursorY - cursorTargetY
        const vx = boundedVelocity(cursorVelocityX, -dx, omega)
        const vy = boundedVelocity(cursorVelocityY, -dy, omega)
        const sx = vx + omega * dx
        const sy = vy + omega * dy
        cursorX = cursorTargetX + (dx + sx * dt) * decay
        cursorY = cursorTargetY + (dy + sy * dt) * decay
        cursorVelocityX = (vx - omega * sx * dt) * decay
        cursorVelocityY = (vy - omega * sy * dt) * decay
        if (cursorX < 0.0 || cursorX > 1.0) {
            cursorX = Math.max(0.0, Math.min(1.0, cursorX))
            cursorVelocityX = 0.0
        }
        if (cursorY < 0.0 || cursorY > 1.0) {
            cursorY = Math.max(0.0, Math.min(1.0, cursorY))
            cursorVelocityY = 0.0
        }
        if (Math.abs(cursorX - cursorTargetX) < 0.0001 && Math.abs(cursorVelocityX) < 0.001) {
            cursorX = cursorTargetX
            cursorVelocityX = 0.0
        }
        if (Math.abs(cursorY - cursorTargetY) < 0.0001 && Math.abs(cursorVelocityY) < 0.001) {
            cursorY = cursorTargetY
            cursorVelocityY = 0.0
        }
    }

    TasksModel {
        id: tasksTracker
    }

    // Non-blocking hover handler for gentle depth-parallax tilt on empty desktop
    HoverHandler {
        enabled: root.configuration.RenderMode > 0 && root.blurProgress < 1.0
        id: desktopHover
        acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
        onPointChanged: if (hovered) root.trackCursor(point.position)
        onHoveredChanged: {
            if (hovered) {
                root.trackCursor(point.position)
            } else {
                root.leaveCursor()
            }
        }
    }

    // Real-dt animation timer (zero timer-drift micro-stutter; 0% GPU behind active windows)
    Timer {
        id: animTimer
        interval: Math.max(8, Math.floor(1000 / Math.max(10, Math.min(120, root.configuration.TargetFps))))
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
            root.advanceCursor(dt)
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
