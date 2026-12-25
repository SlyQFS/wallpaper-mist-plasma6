set(kwin_wallpapermist_config_SRCS
    wallpapermist_config.cpp
    wallpapermist_config.ui
)

kconfig_add_kcfg_files(kwin_wallpapermist_config_SRCS
    ../wallpapermistconfig.kcfgc
)

kcoreaddons_add_plugin(kwin_wallpapermist_config
    SOURCES ${kwin_wallpapermist_config_SRCS}
    INSTALL_NAMESPACE "kwin/effects/configs"
)

target_include_directories(kwin_wallpapermist_config
    PRIVATE
        ${CMAKE_CURRENT_SOURCE_DIR}/..
        ${CMAKE_CURRENT_BINARY_DIR}/..
)

target_link_libraries(kwin_wallpapermist_config
    PRIVATE
        Qt6::Core
        Qt6::Gui
        Qt6::Widgets
        Qt6::DBus
        KF6::ConfigCore
        KF6::ConfigWidgets
        KF6::CoreAddons
        KF6::I18n
        KF6::KCMUtils
)
