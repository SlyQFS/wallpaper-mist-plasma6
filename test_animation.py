"""Run with python test_animation.py in a Qt 6 desktop session."""
import os
from pathlib import Path
from xml.etree import ElementTree

from PySide6.QtCore import QPoint, QPointF, QUrl
from PySide6.QtGui import QGuiApplication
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
        readonly property alias ticking: animTimer.running
        property bool freezeClock: true
    """).replace("TasksModel {", "Item { property bool existsWindowActive: root.focusedWindow")
    qml = qml.replace("running: !(root.configuration", "running: !root.freezeClock && !(root.configuration")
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

    mode_frames = []
    for mode in range(3):
        root.setProperty("configuration", dict(config, RenderMode=mode))
        start = frame(0)
        middle = frame(0.125)
        assert start != middle, f"Mode {mode} does not animate"
        end = frame(1)
        assert max(abs(a - b) for a, b in zip(start, end)) <= 1, f"Mode {mode} has a phase seam"
        mode_frames.append(middle)
    assert len(set(mode_frames)) == 3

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
    QTest.qWait(20)
    assert root.property("cursorTargetX") == 0.5
    assert root.property("cursorTargetY") == 0.5
    root.setProperty("focusedWindow", False)
    QTest.qWait(650)
    reset_cursor()
    root.setProperty("configuration", config)
    root.setProperty("freezeClock", False)
    root.setProperty("focusedWindow", True)
    QTest.qWait(220)
    assert 0 < root.property("blurProgress") < 1
    QTest.qWait(400)
    assert not root.property("ticking")
    frozen = root.property("phase")
    QTest.qWait(100)
    assert frozen == root.property("phase")
    root.setProperty("focusedWindow", False)
    QTest.qWait(250)
    assert 0 < root.property("blurProgress") < 1
    QTest.qWait(450)
    assert root.property("ticking") and frozen != root.property("phase")
    view.close()
    print("All three modes animate and loop; spring settles at 30/60/100/120 fps, no rebound at stop, all targets hold through hover loss, Active Blur pauses and resumes.")


if __name__ == "__main__":
    test_animation()
