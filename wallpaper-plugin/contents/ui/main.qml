import QtQuick
import QtQuick.Effects
import org.kde.plasma.plasmoid

WallpaperItem {
    id: root

    readonly property bool effectsEnabled: GraphicsInfo.api !== GraphicsInfo.Software
                                           && wallpaperImage.status === Image.Ready
                                           && livingShader.status !== ShaderEffect.Error
                                           && structureMap.status !== ShaderEffect.Error
                                           && gradientMap.status !== ShaderEffect.Error
    property real phase: 0.0
    property real glassPhase: 0.0
    property real cursorX: 0.5
    property real cursorY: 0.5
    property real cursorTargetX: 0.5
    property real cursorTargetY: 0.5
    property real cursorVelocityX: 0.0
    property real cursorVelocityY: 0.0
    property double lastTickMs: Date.now()

    // Exact proven active-window tracking from a2n.blur
    readonly property bool hasActiveWindow: tasksTracker.existsWindowActive
    readonly property bool screenCovered: tasksTracker.screenCovered
    readonly property real blurTarget: (effectsEnabled && root.configuration.EnableActiveBlur && hasActiveWindow) ? 1.0 : 0.0
    property real blurProgress: 0
    property real blurVelocity: 0
    property double lastFocusMs: 0
    property real focusAccent: 1
    property real targetAccent: 1

    // A hidden desktop must not resume an old transition with stale momentum.
    onScreenCoveredChanged: if (screenCovered) blurVelocity = 0

    onBlurTargetChanged: {
        const now = Date.now()
        if (!screenCovered) targetAccent = Math.min(1, Math.max(0, (now - lastFocusMs - 450) / 900))
        lastFocusMs = now
        if (blurTarget > 0) centerCursor()
    }

    // Critically damped like the cursor, but retain momentum across focus reversals.
    FrameAnimation {
        id: transition
        running: !root.screenCovered && root.blurProgress !== root.blurTarget
        onTriggered: {
            const dt = Math.min(frameTime, 0.025)
            const omega = 12
            const decay = Math.exp(-omega * dt)
            root.focusAccent += (root.targetAccent - root.focusAccent) * (1 - decay * decay)
            if (Math.abs(root.targetAccent - root.focusAccent) < 0.001) root.focusAccent = root.targetAccent
            const offset = root.blurProgress - root.blurTarget
            const slope = root.blurVelocity + omega * offset
            root.blurVelocity = (root.blurVelocity - omega * slope * dt) * decay
            root.blurProgress = root.blurTarget + (offset + slope * dt) * decay
            root.advanceScene(dt)
            if (Math.abs(root.blurProgress - root.blurTarget) < 0.001 && Math.abs(root.blurVelocity) < 0.02) {
                root.blurVelocity = 0
                root.blurProgress = root.blurTarget
            }
        }
    }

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
        enabled: root.effectsEnabled && !root.screenCovered && root.configuration.RenderMode > 0 && root.blurTarget === 0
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

    function advanceScene(dt) {
        if (blurTarget === 0) advanceCursor(dt)
        const speed = Math.max(0.05, configuration.AnimationSpeed / 100.0)
        const step = dt * speed * 0.14
        if (blurProgress < 1) phase = (phase + step * (1 - blurProgress)) % 1.0
        if (blurProgress > 0) glassPhase = (glassPhase + step) % 1.0
    }

    readonly property int maxFps: Math.max(10, Math.min(120, configuration.TargetFps))
    readonly property bool cursorMoving: blurTarget === 0 && configuration.RenderMode > 0
        && (cursorX !== cursorTargetX || cursorY !== cursorTargetY
            || cursorVelocityX !== 0 || cursorVelocityY !== 0)
    readonly property int idleFps: Math.min(maxFps, Math.max(blurProgress >= 1 ? 24 : 30,
        Math.ceil((blurProgress >= 1 ? 24 : 30) * configuration.AnimationSpeed / 24)))
    readonly property int effectiveFps: configuration.AdaptiveFps && !cursorMoving ? idleFps : maxFps

    // Outside focus transitions respect the configured frame cap.
    Timer {
        id: animTimer
        interval: Math.max(8, Math.floor(1000 / root.effectiveFps))
        repeat: true
        running: root.effectsEnabled && !root.screenCovered && !transition.running
        onRunningChanged: {
            if (running) {
                root.lastTickMs = Date.now()
            }
        }
        onTriggered: {
            const now = Date.now()
            const dt = Math.min(0.15, Math.max(0.0, (now - root.lastTickMs) * 0.001))
            root.lastTickMs = now
            root.advanceScene(dt)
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
        hideSource: root.effectsEnabled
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

    // Bake static contour data at six samples per low-resolution texel.
    ShaderEffect {
        id: structureMap
        width: 384
        height: 216
        visible: false
        blending: false
        layer.enabled: true
        layer.smooth: true
        layer.format: ShaderEffectSource.RGBA16F
        property variant u_lowRes: lowResSource
        property real u_components: 0.0
        fragmentShader: Qt.resolvedUrl("shaders/structure.frag.qsb")
    }

    ShaderEffect {
        id: gradientMap
        width: structureMap.width
        height: structureMap.height
        visible: false
        blending: false
        layer.enabled: true
        layer.smooth: true
        layer.format: ShaderEffectSource.RGBA16F
        property variant u_lowRes: lowResSource
        property real u_components: 1.0
        fragmentShader: Qt.resolvedUrl("shaders/structure.frag.qsb")
    }

    // Cache the frosted wallpaper, so focus changes never rebuild the blur chain.
    MultiEffect {
        id: frost
        anchors.fill: parent
        source: wpSource
        visible: false
        layer.enabled: true
        layer.textureSize: Qt.size(Math.max(1, width / 2), Math.max(1, height / 2))
        autoPaddingEnabled: false
        blurEnabled: true
        blur: root.configuration.BlurAmount / 100.0
        blurMax: 64
        saturation: 0.16
    }

    ShaderEffect {
        id: livingShader
        anchors.fill: parent
        visible: root.effectsEnabled

        property variant u_source: wpSource
        property variant u_frost: frost
        property variant u_structure: structureMap
        property variant u_gradient: gradientMap
        property variant u_lowRes: lowResSource
        property real u_phase: root.phase
        property real u_aspect: width / Math.max(1, height)
        property real u_waveOpacity: root.configuration.WaveOpacity / 100.0
        property real u_flowStrength: root.configuration.FlowStrength / 100.0
        property real u_renderMode: root.configuration.RenderMode
        property real u_preset: root.configuration.PalettePreset
        property real u_enableMotes: root.configuration.EnableMotes ? 1.0 : 0.0
        property real u_matteFactor: root.blurProgress
        property real u_focusAccent: root.focusAccent
        property real u_matteOpacity: root.configuration.MatteOpacity / 100.0
        property vector2d u_cursor: Qt.vector2d(root.cursorX, root.cursorY)

        fragmentShader: Qt.resolvedUrl("shaders/living.frag.qsb")

        // Once the desktop phase stops, Qt reuses this layer until its inputs change.
        layer.enabled: root.blurProgress > 0
        layer.samplerName: "u_source"
        layer.effect: ShaderEffect {
            property variant u_source
            property variant u_lowRes: lowResSource
            property real u_phase: root.glassPhase
            property real u_aspect: livingShader.u_aspect
            property real u_renderMode: livingShader.u_renderMode
            property real u_preset: livingShader.u_preset
            property real u_enableMotes: livingShader.u_enableMotes
            property real u_strength: livingShader.u_waveOpacity * root.blurProgress * root.blurProgress
            fragmentShader: Qt.resolvedUrl("shaders/frost.frag.qsb")
        }
    }
}
