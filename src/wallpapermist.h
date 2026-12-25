#pragma once

#include "effect/effect.h"

#include <QElapsedTimer>
#include <QHash>
#include <QTimer>
#include <memory>

namespace KWin
{

class GLFramebuffer;
class GLShader;
class GLTexture;
class GLVertexBuffer;

/**
 * Thin C++ KWin shell for Wallpaper Mist (E1+ Contour-Guided Waves).
 *
 * All contour tracing, tangent advection, and unique 4-stop gradient LUT generation
 * live in the Rust static library `libwallpapermist_core.a` (called via FFI ONLY when
 * the wallpaper or settings change).
 *
 * Runtime GPU work is strictly 1 quad with 2 tiny cached texture lookups (128x72 + 256x1),
 * throttled to TargetFps (default 24 FPS) and auto-paused when fullscreen or locked.
 */
class WallpaperMistEffect : public Effect
{
    Q_OBJECT

public:
    WallpaperMistEffect();
    ~WallpaperMistEffect() override;

    void reconfigure(ReconfigureFlags flags) override;
    bool isActive() const override;
    int requestedEffectChainPosition() const override;
    bool blocksDirectScanout() const override;

    bool drawWindow(const RenderTarget &renderTarget,
                    const RenderViewport &viewport,
                    EffectWindow *w,
                    int mask,
                    const Region &deviceRegion,
                    WindowPaintData &data) override;

public Q_SLOTS:
    void slotWindowAdded(EffectWindow *w);
    void slotWindowDeleted(EffectWindow *w);
    void slotWindowDamaged(EffectWindow *w);

private:
    static constexpr int kBakeWidth = 128;
    static constexpr int kBakeHeight = 72;
    static constexpr int kGradLutWidth = 256;

    struct ScreenBake {
        std::unique_ptr<GLTexture> sourceTex;
        std::unique_ptr<GLTexture> wallpaperTex;
        std::unique_ptr<GLFramebuffer> wallpaperFbo;
        std::unique_ptr<GLTexture> flowFieldTex;
        std::unique_ptr<GLTexture> tangentFlowTex;
        std::unique_ptr<GLTexture> gradientLutTex;
        std::unique_ptr<GLFramebuffer> sourceFbo;
        bool baked = false;
        bool needsBake = true;
        bool requestedFullRepaint = false;
        // Smooth Active Blur / covered-window freeze state
        double phase = 0.0;
        float speedFactor = 1.0f;   // smoothly eases 1.0 -> 0.0 when a window sits above desktop
        float opacityFactor = 1.0f; // subtly dims while blurred so Active Blur looks clean
        float matteFactor = 0.0f;   // smoothly eases 0.0 -> 1.0 for matte frosted glass behind windows
    };

    bool ensureResources();
    void cleanupResources();
    ScreenBake &getOrCreateBake(EffectWindow *w);
    bool bakeWallpaperViaRust(const RenderTarget &renderTarget,
                              const RenderViewport &viewport,
                              EffectWindow *w,
                              ScreenBake &bake);
    void drawWaveOverlay(const RenderTarget &renderTarget,
                         const RenderViewport &viewport,
                         EffectWindow *w,
                         const Region &deviceRegion,
                         const ScreenBake &bake);
    bool isCoveredByWindowOnScreen(LogicalOutput *screen) const;
    bool isFullscreenWindowOnScreen(LogicalOutput *screen) const;
    void scheduleNextTick();
    void markAllBakesDirty();

    std::unique_ptr<GLShader> m_runtimeShader;
    std::unique_ptr<GLShader> m_livingShader;
    std::unique_ptr<GLVertexBuffer> m_quadVbo;

    QHash<EffectWindow *, std::shared_ptr<ScreenBake>> m_bakes;
    QTimer m_repaintTimer;
    QTimer m_rebakeDebounceTimer;
    QElapsedTimer m_clock;
    qint64 m_lastTickMs = 0;

    // Cached config values
    int m_renderMode = 1; // 0 = Classic Waves (saved v6), 1 = Cinematic Living v2
    int m_palettePreset = 0;
    float m_waveOpacity = 0.62f;
    float m_edgeStrength = 0.92f;
    float m_borderDepth = 0.70f;
    float m_harmonize = 0.65f;
    bool m_useFixedPalette = false;
    float m_cursorGlow = 0.35f;
    float m_matteOpacity = 0.26f;
    float m_freezeSpeed = 2.4f;
    float m_waveScale = 1.0f;
    float m_animationSpeed = 0.24f;
    int m_targetFps = 24;
    bool m_pauseWhenCovered = true;

    bool m_resourcesReady = false;
    bool m_resourcesFailed = false;
};

} // namespace KWin
