"""Run with python test_animation.py in a Qt 6 desktop session."""
import os
import tempfile
from pathlib import Path
from xml.etree import ElementTree

from PySide6.QtCore import QPoint, QPointF, QUrl
from PySide6.QtGui import QColor, QGuiApplication, QImage, QPainter
from PySide6.QtQml import QQmlComponent
from PySide6.QtQuick import QQuickView
from PySide6.QtTest import QTest


def test_animation():
    os.environ["QSG_RENDER_LOOP"] = "basic"
    app = QGuiApplication.instance() or QGuiApplication([])
    view = QQuickView()
    contents = Path(__file__).resolve().parent / "wallpaper-plugin/contents"
    defaults = ElementTree.parse(contents / "config/main.xml")
    config = {}
    for entry in defaults.findall(".//{*}entry"):
        raw = entry[0].text or ""
        kind = entry.get("type")
        config[entry.get("name")] = int(raw) if kind == "Int" else raw == "true" if kind == "Bool" else raw
    config.update(Image=QUrl.fromLocalFile(str(contents.parent.parent / "assets/preview.gif")).toString(),
                  EnableActiveBlur=True, EnableMotes=True)
    # Use the real rendering stack without a Plasma containment or live task model.
    path = contents / "ui/main.qml"
    qml = path.read_text().replace("import org.kde.plasma.plasmoid", "")
    qml = qml.replace("WallpaperItem {", """Item {
        width: 480
        height: 270
        property var configuration
        property bool focusedWindow: false
        property bool covered: false
        readonly property bool ticking: animTimer.running || transition.running
        property bool freezeClock: true
        property bool manualCursor: true
        property real testMatte: -1
        property bool swapSharpSource: false
        property int testStructure: 0
        ShaderEffect {
            anchors.fill: parent
            z: 100
            visible: root.testStructure > 0
            blending: false
            property variant source: root.testStructure === 1 ? structureMap : gradientMap
        }
    """).replace("TasksModel {", "Item { property bool screenCovered: root.covered; property bool existsWindowActive: root.focusedWindow")
    qml = qml.replace("running: root.effectsEnabled", "running: !root.freezeClock && root.effectsEnabled")
    qml = qml.replace("enabled: root.effectsEnabled && !root.screenCovered", "enabled: !root.manualCursor && root.effectsEnabled && !root.screenCovered")
    qml = qml.replace("u_matteFactor: root.blurProgress", "u_matteFactor: root.testMatte < 0 ? root.blurProgress : root.testMatte")
    qml = qml.replace("u_source: wpSource", "u_source: root.swapSharpSource ? lowResSource : wpSource")
    url = QUrl.fromLocalFile(str(path))
    component = QQmlComponent(view.engine())
    component.setData(qml.encode(), url)
    root = component.createWithInitialProperties({"configuration": config})
    assert root, component.errors()
    view.setContent(url, component, root)
    view.show()

    def frame(phase):
        root.setProperty("phase", phase)
        QTest.qWait(100)
        image = view.grabWindow()
        assert not image.isNull()
        return bytes(image.constBits())

    if os.environ.get("QT_QUICK_BACKEND") == "software":
        root.setProperty("freezeClock", False)
        still = frame(0)
        assert not root.property("ticking")
        assert len(set(still)) > 32 and still == frame(0.5)
        view.close()
        print("Software rendering shows a static wallpaper without a timer.")
        return

    # Both baked maps must follow wallpaper changes, not only the full-size texture.
    with tempfile.TemporaryDirectory() as tmp:
        replacement = QImage(480, 270, QImage.Format.Format_RGB32)
        replacement.fill(QColor("#202034"))
        painter = QPainter(replacement)
        painter.fillRect(100, 25, 280, 220, QColor("#a8b8c2"))
        painter.fillRect(150, 80, 110, 150, QColor("#c27080"))
        painter.end()
        filename = str(Path(tmp) / "replacement.png")
        assert replacement.save(filename)
        for kind in (1, 2):
            root.setProperty("testStructure", kind)
            original = frame(0.125)
            root.setProperty("configuration", dict(config, Image=QUrl.fromLocalFile(filename).toString()))
            QTest.qWait(250)
            assert original != frame(0.125), f"Structure map {kind} did not update"
            root.setProperty("configuration", config)
            QTest.qWait(250)
            assert original == frame(0.125), f"Structure map {kind} is stale after returning"
        root.setProperty("testStructure", 0)

    mode_frames = []
    for mode in range(4):
        root.setProperty("configuration", dict(config, RenderMode=mode))
        start = frame(0)
        middle = frame(0.125)
        assert start != middle, f"Mode {mode} does not animate"
        end = frame(1)
        assert max(abs(a - b) for a, b in zip(start, end)) <= 1, f"Mode {mode} has a phase seam"
        mode_frames.append(middle)
    assert len(set(mode_frames)) == 4

    # The Nacre reflection responds to tilt even with time frozen.
    root.setProperty("cursorX", 0.9)
    tilted = frame(0.125)
    assert tilted != mode_frames[3]
    root.setProperty("cursorX", 0.5)
    assert frame(0.125) == mode_frames[3]

    # With phase and tilt fixed, Nacre should not flash brighter than both endpoints.
    root.setProperty("cursorX", 0.98)
    root.setProperty("cursorY", 0.02)
    clear = frame(0.125)
    root.setProperty("testMatte", 0.5)
    halfway = frame(0.125)
    root.setProperty("testMatte", 1.0)
    frosted = frame(0.125)
    spikes = sum(b > max(a, c) + 4 for a, b, c in zip(clear, halfway, frosted))
    assert spikes < len(clear) * 0.005, "Nacre flashes during focus changes"
    root.setProperty("testMatte", -1.0)

    # Exercise the actual QML spring at different frame intervals.
    def reset_cursor():
        for axis in ("X", "Y"):
            root.setProperty("cursor" + axis, 0.5)
            root.setProperty("cursorTarget" + axis, 0.5)
            root.setProperty("cursorVelocity" + axis, 0.0)

    for frequency in (30, 60, 100, 120):
        reset_cursor()
        root.trackCursor(QPointF(0.9 * root.width(), 0.1 * root.height()))
        target = root.property("cursorTargetX")
        last = 0.5
        for _ in range(frequency // 2):
            root.advanceCursor(1 / frequency)
            current = root.property("cursorX")
            assert last <= current <= target
            last = current
        assert abs(last - target) < 0.001
        root.trackCursor(QPointF(0.1 * root.width(), 0.9 * root.height()))
        for _ in range(frequency):
            root.advanceCursor(1 / frequency)
        assert abs(root.property("cursorX") - root.property("cursorTargetX")) < 0.001
        root.trackCursor(QPointF(0.5 * root.width(), 0.5 * root.height()))
        for _ in range(frequency):
            root.advanceCursor(1 / frequency)
        assert root.property("cursorX") == 0.5
        assert root.property("cursorVelocityX") == 0.0

        # Retargeting does not change position before the next integration step.
        root.trackCursor(QPointF(0.9 * root.width(), 0.1 * root.height()))
        for _ in range(max(1, frequency // 20)):
            root.advanceCursor(1 / frequency)
        moving = root.property("cursorX")
        velocity = root.property("cursorVelocityX")
        assert velocity > 0.0
        root.trackCursor(QPointF(0.1 * root.width(), 0.9 * root.height()))
        assert root.property("cursorX") == moving
        assert root.property("cursorVelocityX") == velocity
        root.advanceCursor(1 / frequency)
        assert 0.0 <= root.property("cursorX") <= 1.0

    # Adaptive FPS never reduces the cursor response or the selected maximum when disabled.
    reset_cursor()
    root.setProperty("configuration", dict(config, RenderMode=3, TargetFps=120, AdaptiveFps=True))
    assert root.property("effectiveFps") == 30
    root.trackCursor(QPointF(0.9 * root.width(), 0.1 * root.height()))
    assert root.property("effectiveFps") == 120
    for _ in range(120):
        root.advanceCursor(1 / 120)
    assert root.property("effectiveFps") == 30
    root.setProperty("configuration", dict(config, RenderMode=3, TargetFps=120, AdaptiveFps=False))
    assert root.property("effectiveFps") == 120
    root.setProperty("configuration", dict(config, RenderMode=3, TargetFps=10, AdaptiveFps=True))
    assert root.property("effectiveFps") == 10
    root.setProperty("configuration", dict(config, RenderMode=3))

    # A fast flick followed by a small correction and stop previously overshot the final target.
    for frequency in (30, 60, 100, 120):
        for sign in (-1, 1):
            reset_cursor()
            root.setProperty("cursorTargetX", 0.5 + 0.45 * sign)
            root.setProperty("cursorTargetY", 0.5 - 0.45 * sign)
            for _ in range(max(1, frequency // 25)):
                root.advanceCursor(1 / frequency)
            near_x = root.property("cursorX") + sign * 0.001
            near_y = root.property("cursorY") - sign * 0.001
            root.setProperty("cursorTargetX", near_x)
            root.setProperty("cursorTargetY", near_y)
            previous_x, previous_y = root.property("cursorX"), root.property("cursorY")
            for i in range(frequency):
                root.advanceCursor((0.8 if i % 2 else 1.2) / frequency)
                current_x, current_y = root.property("cursorX"), root.property("cursorY")
                assert -1e-12 <= sign * (current_x - previous_x) <= sign * (near_x - previous_x) + 1e-12
                assert -1e-12 <= -sign * (current_y - previous_y) <= -sign * (near_y - previous_y) + 1e-12
                previous_x, previous_y = current_x, current_y
            assert root.property("cursorVelocityX") == 0.0
            assert root.property("cursorVelocityY") == 0.0
            assert abs(root.property("cursorX") - near_x) < 1e-6
            assert abs(root.property("cursorY") - near_y) < 1e-6
            stopped = frame(0.125)
            for _ in range(frequency):
                root.advanceCursor(1 / frequency)
            assert stopped == frame(0.125), "The settled parallax still moves"

    # Only the pointer-event checks need real hover input. In XWayland a spontaneous
    # enter event can otherwise retarget a spring driven manually by the test.
    root.setProperty("manualCursor", False)
    QTest.qWait(100)
    # All four corners retain their targets across transient hover losses.
    for side_x in (0, 1):
        for side_y in (0, 1):
            x = 1 if side_x == 0 else root.width() - 1
            y = 1 if side_y == 0 else root.height() - 1
            QTest.mouseMove(view, QPoint(int(x), int(y)))
            QTest.qWait(60)
            assert root.property("cursorTargetX") == side_x
            assert root.property("cursorTargetY") == side_y
            for _ in range(3):
                root.leaveCursor()
                QTest.qWait(100)
                assert root.property("cursorTargetX") == side_x
                assert root.property("cursorTargetY") == side_y
                root.trackCursor(QPointF(x + (4 if side_x == 0 else -4),
                                       y + (4 if side_y == 0 else -4)))
            root.leaveCursor()
            QTest.qWait(300)
            assert root.property("cursorTargetX") == side_x
            assert root.property("cursorTargetY") == side_y

    # Away from an edge, a transient leave does not retarget the spring.
    QTest.mouseMove(view, QPoint(360, 90))
    QTest.qWait(100)
    expected_x = (360 - 24) / (480 - 48)
    expected_y = (90 - 13.5) / (270 - 27)
    assert abs(root.property("cursorTargetX") - expected_x) < 0.02
    assert abs(root.property("cursorTargetY") - expected_y) < 0.02
    root.leaveCursor()
    QTest.qWait(100)
    assert abs(root.property("cursorTargetX") - expected_x) < 0.02
    root.trackCursor(QPointF(360, 90))
    QTest.qWait(300)
    assert abs(root.property("cursorTargetX") - expected_x) < 0.02
    root.leaveCursor()
    QTest.qWait(500)
    assert abs(root.property("cursorTargetX") - expected_x) < 0.02
    assert abs(root.property("cursorTargetY") - expected_y) < 0.02
    root.setProperty("focusedWindow", True)
    QTest.qWait(240)
    assert root.property("cursorTargetX") == 0.5
    assert root.property("cursorTargetY") == 0.5
    partial = root.property("blurProgress")
    assert 0 < partial < 1
    root.setProperty("focusedWindow", False)
    QTest.qWait(90)
    assert root.property("blurProgress") < partial
    QTest.qWait(750)
    assert root.property("blurProgress") == 0
    for focused in (True, False, True, False):
        root.setProperty("focusedWindow", focused)
        QTest.qWait(130)
        assert 0 <= root.property("blurProgress") <= 1
    QTest.qWait(100)
    assert root.property("focusAccent") < 0.01
    QTest.qWait(700)
    reset_cursor()
    root.setProperty("configuration", config)
    root.setProperty("freezeClock", False)
    # A covering window freezes the scene. Closing it should resume without a blur flash.
    root.setProperty("covered", True)
    root.setProperty("focusedWindow", True)
    frozen = root.property("phase")
    QTest.qWait(160)
    assert not root.property("ticking") and root.property("phase") == frozen
    assert root.property("blurProgress") == 0
    root.setProperty("focusedWindow", False)
    root.setProperty("covered", False)
    QTest.qWait(100)
    assert root.property("blurProgress") == 0 and root.property("ticking")
    # During focus changes both uniforms must advance together even at a low idle FPS.
    root.setProperty("configuration", dict(config, TargetFps=10))
    phases = []
    root.blurProgressChanged.connect(lambda: phases.append(root.property("phase")))
    root.setProperty("focusedWindow", True)
    QTest.qWait(220)
    assert 0 < root.property("blurProgress") < 1
    assert len(phases) >= 3 and len(set(phases)) == len(phases)
    QTest.qWait(750)
    assert root.property("blurProgress") == 1
    assert root.property("ticking")
    frozen = root.property("phase")
    glass = root.property("glassPhase")
    QTest.qWait(220)
    assert frozen == root.property("phase") and glass != root.property("glassPhase")
    root.setProperty("covered", True)
    glass = root.property("glassPhase")
    QTest.qWait(160)
    assert not root.property("ticking") and glass == root.property("glassPhase")
    root.setProperty("freezeClock", True)
    root.setProperty("covered", False)
    for mode in range(4):
        root.setProperty("configuration", dict(config, RenderMode=mode))
        root.setProperty("glassPhase", 0.0)
        start = frame(frozen)
        # At full blur even the lighting masks must be independent of the sharp texture.
        root.setProperty("swapSharpSource", True)
        assert start == frame(frozen), f"Sharp details leak through blur in mode {mode}"
        root.setProperty("swapSharpSource", False)
        # Compare two seconds at default speed. A single changed pixel isn't motion.
        root.setProperty("glassPhase", 2 * 0.14 * config["AnimationSpeed"] / 100)
        moved = sum(abs(a - b) >= 4 for a, b in zip(start, frame(frozen)))
        assert moved > len(start) * 0.05, f"Glass barely moves in mode {mode}: {moved / len(start):.1%}"
        root.setProperty("glassPhase", 1.0)
        assert max(abs(a-b) for a,b in zip(start, frame(frozen))) <= 1
    root.setProperty("freezeClock", False)
    root.setProperty("focusedWindow", False)
    QTest.qWait(250)
    assert 0 < root.property("blurProgress") < 1
    QTest.qWait(600)
    assert root.property("blurProgress") == 0
    assert root.property("ticking") and frozen != root.property("phase")
    view.close()
    print("All four modes animate and loop; spring settles at 30/60/100/120 fps, no rebound at stop, all targets hold through hover loss, glass animates in four modes and pauses under covering windows.")


if __name__ == "__main__":
    test_animation()
