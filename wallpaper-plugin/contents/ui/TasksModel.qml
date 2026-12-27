import QtQuick
import org.kde.taskmanager as TaskManager

Item {
    id: root

    // A dialog can take focus while the window behind it still covers the desktop.
    readonly property bool existsWindowActive: children.some(item => item !== tasks && item.isActive)
    readonly property bool screenCovered: children.some(item => item !== tasks && item.coversScreen)

    TaskManager.VirtualDesktopInfo { id: desktops }
    TaskManager.ActivityInfo { id: activities }

    Repeater {
        id: tasks
        model: TaskManager.TasksModel {
            groupMode: TaskManager.TasksModel.GroupDisabled
            virtualDesktop: desktops.currentDesktop
            filterByVirtualDesktop: true
            activity: activities.currentActivity
            filterByActivity: true
            screenGeometry: Qt.rect(root.Screen.virtualX, root.Screen.virtualY,
                                    root.Screen.width, root.Screen.height)
            filterByScreen: true
            filterMinimized: true
            filterHidden: true
        }
        Item {
            readonly property bool isActive: model.IsActive
            readonly property bool coversScreen: model.IsFullScreen || model.IsMaximized
        }
    }
}
