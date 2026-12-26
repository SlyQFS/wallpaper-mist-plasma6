"""Run with python test_animation.py in a Qt 6 desktop session."""
import os
from pathlib import Path
from xml.etree import ElementTree

from PySide6.QtCore import QUrl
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
    config = {e.get("name"): e[0].text for e in defaults.findall(".//{*}entry")}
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
        property alias ticking: animTimer.running
    """).replace("TasksModel {", "Item { property bool existsWindowActive: root.focusedWindow")
    url = QUrl.fromLocalFile(str(path))
    component = QQmlComponent(view.engine())
    component.setData(qml.encode(), url)
    root = component.createWithInitialProperties({"configuration": config})
    assert root, component.errors()
    view.setContent(url, component, root)
    root.setProperty("ticking", False)
    view.show()

    def frame(phase):
        root.setProperty("phase", phase)
        QTest.qWait(100)
        image = view.grabWindow()
        assert not image.isNull()
        return bytes(image.constBits())

    start = frame(0)
    assert start != frame(0.125)
    end = frame(1)
    assert max(abs(a - b) for a, b in zip(start, end)) <= 1
    root.setProperty("ticking", True)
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


if __name__ == "__main__":
    test_animation()
