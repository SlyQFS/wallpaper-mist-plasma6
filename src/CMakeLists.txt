set(RUST_CRATE_DIR "${CMAKE_SOURCE_DIR}/rust/wallpapermist_core")
set(RUST_STATIC_LIB "${RUST_CRATE_DIR}/target/release/libwallpapermist_core.a")

add_custom_command(
    OUTPUT "${RUST_STATIC_LIB}"
    COMMAND cargo build --release --manifest-path "${RUST_CRATE_DIR}/Cargo.toml"
    DEPENDS
        "${RUST_CRATE_DIR}/Cargo.toml"
        "${RUST_CRATE_DIR}/src/lib.rs"
    COMMENT "Building Rust core library (libwallpapermist_core.a)"
    VERBATIM
)

add_custom_target(wallpapermist_core_rs DEPENDS "${RUST_STATIC_LIB}")

set(wallpapermist_SOURCES
    main.cpp
    wallpapermist.cpp
    shaders/shaders.qrc
)

list(APPEND CMAKE_AUTOMOC_MACRO_NAMES
    KWIN_EFFECT_FACTORY
    KWIN_EFFECT_FACTORY_SUPPORTED
    KWIN_EFFECT_FACTORY_ENABLED
    KWIN_EFFECT_FACTORY_SUPPORTED_ENABLED
)

kconfig_add_kcfg_files(wallpapermist_SOURCES
    wallpapermistconfig.kcfgc
)

kcoreaddons_add_plugin(wallpapermist
    SOURCES ${wallpapermist_SOURCES}
    INSTALL_NAMESPACE "kwin/effects/plugins"
)

add_dependencies(wallpapermist wallpapermist_core_rs)

target_link_libraries(wallpapermist
    PRIVATE
        KWin::kwin
        Qt6::Core
        Qt6::Gui
        KF6::ConfigCore
        KF6::ConfigGui
        KF6::CoreAddons
        epoxy::epoxy
        "${RUST_STATIC_LIB}"
        pthread
        dl
        m
)

add_subdirectory(kcm)
