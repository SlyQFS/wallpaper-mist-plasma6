#include "wallpapermist.h"

#include "core/rendertarget.h"
#include "core/renderviewport.h"
#include "effect/effecthandler.h"
#include "effect/effectwindow.h"
#include "opengl/glframebuffer.h"
#include "opengl/glshader.h"
#include "opengl/glshadermanager.h"
#include "opengl/gltexture.h"
#include "opengl/glvertexbuffer.h"
#include "wallpapermistconfig.h"

#include <QDir>
#include <QFile>
#include <QImage>
#include <QMatrix4x4>
#include <QStandardPaths>
#include <QVector2D>
#include <QVector4D>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <numbers>

extern "C" {
uint64_t wm_hash_bytes(const uint8_t *data, size_t len);

int wm_generate_gradient_lut(const uint8_t *src_rgba,
                             uint32_t src_width,
                             uint32_t src_height,
                             int32_t preset,
                             int32_t use_fixed_palette,
                             float harmonize,
                             uint8_t *out_lut_rgba,
                             uint32_t lut_width);

int wm_bake_contour_flow(const uint8_t *src_rgba,
                         uint32_t width,
                         uint32_t height,
                         float border_depth,
                         uint8_t *out_flow_rgba);

int wm_bake_tangent_flow(const uint8_t *src_rgba,
                         uint32_t width,
                         uint32_t height,
                         uint8_t *out_vec_rgba);
}

namespace KWin
{

namespace
{

QByteArray readShaderResource(const QString &path)
{
    QFile file(path);
    if (!file.open(QIODevice::ReadOnly)) {
        return {};
    }
    return file.readAll();
}

std::unique_ptr<GLTexture> createRgbaTexture(int width, int height, GLenum wrap)
{
    auto tex = GLTexture::allocate(GL_RGBA8, QSize(width, height));
    if (!tex) {
        return nullptr;
    }
    tex->setFilter(GL_LINEAR);
    tex->setWrapMode(wrap);
    return tex;
}

} // namespace

WallpaperMistEffect::WallpaperMistEffect()
{
    reconfigure(ReconfigureAll);
    m_clock.start();
    m_lastTickMs = m_clock.elapsed();

    connect(effects, &EffectsHandler::windowAdded, this, &WallpaperMistEffect::slotWindowAdded);
    connect(effects, &EffectsHandler::windowDeleted, this, &WallpaperMistEffect::slotWindowDeleted);

    const auto existing = effects->stackingOrder();
    for (EffectWindow *w : existing) {
        slotWindowAdded(w);
    }

    m_rebakeDebounceTimer.setSingleShot(true);
    m_rebakeDebounceTimer.setInterval(260);
    connect(&m_rebakeDebounceTimer, &QTimer::timeout, this, [this]() {
        markAllBakesDirty();
        for (auto it = m_bakes.cbegin(); it != m_bakes.cend(); ++it) {
            if (it.key() && it.key()->isVisible()) {
                effects->addRepaint(it.key()->frameGeometry());
            }
        }
    });

    m_repaintTimer.setTimerType(Qt::CoarseTimer);
    connect(&m_repaintTimer, &QTimer::timeout, this, [this]() {
        const qint64 nowMs = m_clock.elapsed();
        const float dt = std::clamp(static_cast<float>(nowMs - m_lastTickMs) * 0.001f, 0.0f, 0.2f);
        m_lastTickMs = nowMs;

        if (m_pauseWhenCovered && effects->isScreenLocked()) {
            return;
        }
        for (auto it = m_bakes.begin(); it != m_bakes.end(); ++it) {
            EffectWindow *w = it.key();
            if (!w || !w->isVisible() || !(*it)) {
                continue;
            }
            ScreenBake &bake = *(*it);
            if (m_pauseWhenCovered && isFullscreenWindowOnScreen(w->screen())) {
                continue;
            }

            // Continuous smooth animation (no freeze/fade trap behind normal windows)
            bake.speedFactor = 1.0f;
            bake.opacityFactor = 1.0f;
            bake.matteFactor = 0.0f;
            bake.phase += static_cast<double>(dt * m_animationSpeed * 1.4f);

            effects->addRepaint(w->frameGeometry());
        }
    });
    scheduleNextTick();
}

WallpaperMistEffect::~WallpaperMistEffect()
{
    m_repaintTimer.stop();
    m_rebakeDebounceTimer.stop();
    if (effects && effects->makeOpenGLContextCurrent()) {
        cleanupResources();
        effects->doneOpenGLContextCurrent();
    }
}

void WallpaperMistEffect::cleanupResources()
{
    m_bakes.clear();
    m_quadVbo.reset();
    m_livingShader.reset();
    m_runtimeShader.reset();
    m_resourcesReady = false;
}

void WallpaperMistEffect::reconfigure(ReconfigureFlags)
{
    WallpaperMistConfig::self()->read();

    const int oldMode = m_renderMode;
    const int oldPreset = m_palettePreset;
    const float oldBorderDepth = m_borderDepth;
    const float oldHarmonize = m_harmonize;
    const bool oldFixed = m_useFixedPalette;
    const int oldFps = m_targetFps;

    m_renderMode = std::clamp(WallpaperMistConfig::renderMode(), 0, 1);
    m_palettePreset = std::clamp(WallpaperMistConfig::palettePreset(), 0, 3);
    m_waveOpacity = static_cast<float>(WallpaperMistConfig::waveOpacity()) / 100.0f;
    m_edgeStrength = static_cast<float>(WallpaperMistConfig::edgeStrength()) / 100.0f;
    m_borderDepth = static_cast<float>(WallpaperMistConfig::borderDepth()) / 100.0f;
    m_harmonize = static_cast<float>(WallpaperMistConfig::harmonize()) / 100.0f;
    m_useFixedPalette = WallpaperMistConfig::useFixedPalette();
    m_cursorGlow = static_cast<float>(WallpaperMistConfig::cursorGlow()) / 100.0f;
    m_matteOpacity = static_cast<float>(WallpaperMistConfig::matteOpacity()) / 100.0f;
    m_freezeSpeed = static_cast<float>(WallpaperMistConfig::freezeSpeed()) / 10.0f;
    m_waveScale = static_cast<float>(WallpaperMistConfig::waveScale()) / 100.0f;
    m_animationSpeed = static_cast<float>(WallpaperMistConfig::animationSpeed()) / 100.0f;
    m_targetFps = std::clamp(WallpaperMistConfig::targetFps(), 10, 60);
    m_pauseWhenCovered = WallpaperMistConfig::pauseWhenCovered();

    if (oldMode != m_renderMode
        || oldPreset != m_palettePreset
        || std::abs(oldBorderDepth - m_borderDepth) > 1e-4f
        || std::abs(oldHarmonize - m_harmonize) > 1e-4f
        || oldFixed != m_useFixedPalette) {
        markAllBakesDirty();
    }

    if (oldFps != m_targetFps) {
        scheduleNextTick();
    }

    effects->addRepaintFull();
}

void WallpaperMistEffect::scheduleNextTick()
{
    const int intervalMs = std::max(16, 1000 / std::max(1, m_targetFps));
    m_repaintTimer.start(intervalMs);
}

void WallpaperMistEffect::markAllBakesDirty()
{
    for (auto it = m_bakes.begin(); it != m_bakes.end(); ++it) {
        if (*it) {
            (*it)->needsBake = true;
            (*it)->requestedFullRepaint = false;
        }
    }
}

bool WallpaperMistEffect::isActive() const
{
    return !m_resourcesFailed && !m_bakes.isEmpty();
}

int WallpaperMistEffect::requestedEffectChainPosition() const
{
    return 20;
}

bool WallpaperMistEffect::blocksDirectScanout() const
{
    return false;
}

void WallpaperMistEffect::slotWindowAdded(EffectWindow *w)
{
    if (!w || !w->isDesktop()) {
        return;
    }
    if (!m_bakes.contains(w)) {
        m_bakes.insert(w, std::make_shared<ScreenBake>());
        connect(w, &EffectWindow::windowDamaged, this, &WallpaperMistEffect::slotWindowDamaged);
    }
}

void WallpaperMistEffect::slotWindowDeleted(EffectWindow *w)
{
    if (!w) {
        return;
    }
    m_bakes.remove(w);
}

void WallpaperMistEffect::slotWindowDamaged(EffectWindow *w)
{
    if (!w || !w->isDesktop()) {
        return;
    }
    m_rebakeDebounceTimer.start();
}

bool WallpaperMistEffect::isCoveredByWindowOnScreen(LogicalOutput *screen) const
{
    if (!screen) {
        return false;
    }
    const auto windows = effects->stackingOrder();
    for (EffectWindow *w : windows) {
        if (!w || !w->isVisible() || w->isMinimized() || w->isDesktop() || w->isDock()) {
            continue;
        }
        if (w->isNormalWindow() && w->screen() == screen) {
            return true;
        }
    }
    return false;
}

bool WallpaperMistEffect::isFullscreenWindowOnScreen(LogicalOutput *screen) const
{
    if (!screen) {
        return false;
    }
    const auto windows = effects->stackingOrder();
    for (EffectWindow *w : windows) {
        if (w->isFullScreen() && w->isVisible() && !w->isDesktop() && w->screen() == screen) {
            return true;
        }
    }
    return false;
}

bool WallpaperMistEffect::ensureResources()
{
    if (m_resourcesReady) {
        return true;
    }
    if (m_resourcesFailed) {
        return false;
    }

    auto *sm = ShaderManager::instance();
    const QByteArray vertSrc = readShaderResource(QStringLiteral(":/effects/wallpapermist/shaders/quad.vert"));
    const QByteArray runtimeSrc = readShaderResource(QStringLiteral(":/effects/wallpapermist/shaders/mist_runtime.frag"));
    const QByteArray livingSrc = readShaderResource(QStringLiteral(":/effects/wallpapermist/shaders/living_runtime.frag"));
    if (vertSrc.isEmpty() || runtimeSrc.isEmpty() || livingSrc.isEmpty()) {
        m_resourcesFailed = true;
        return false;
    }

    m_runtimeShader = sm->loadShaderFromCode(vertSrc, runtimeSrc);
    m_livingShader = sm->loadShaderFromCode(vertSrc, livingSrc);
    if (!m_runtimeShader || !m_livingShader) {
        m_resourcesFailed = true;
        return false;
    }

    m_quadVbo = std::make_unique<GLVertexBuffer>(GLVertexBuffer::Static);
    const std::array<GLVertex2D, 6> unitQuad = {{
        {QVector2D(0.0f, 0.0f), QVector2D(0.0f, 0.0f)},
        {QVector2D(1.0f, 0.0f), QVector2D(1.0f, 0.0f)},
        {QVector2D(1.0f, 1.0f), QVector2D(1.0f, 1.0f)},
        {QVector2D(0.0f, 0.0f), QVector2D(0.0f, 0.0f)},
        {QVector2D(1.0f, 1.0f), QVector2D(1.0f, 1.0f)},
        {QVector2D(0.0f, 1.0f), QVector2D(0.0f, 1.0f)},
    }};
    m_quadVbo->setVertices(unitQuad);

    m_resourcesReady = true;
    return true;
}

WallpaperMistEffect::ScreenBake &WallpaperMistEffect::getOrCreateBake(EffectWindow *w)
{
    auto &ptr = m_bakes[w];
    if (!ptr) {
        ptr = std::make_shared<ScreenBake>();
    }
    return *ptr;
}

bool WallpaperMistEffect::bakeWallpaperViaRust(const RenderTarget &renderTarget,
                                               const RenderViewport &viewport,
                                               EffectWindow *w,
                                               ScreenBake &bake)
{
    if (!bake.sourceTex) {
        bake.sourceTex = createRgbaTexture(kBakeWidth, kBakeHeight, GL_CLAMP_TO_EDGE);
        if (!bake.sourceTex) {
            return false;
        }
        bake.sourceFbo = std::make_unique<GLFramebuffer>(bake.sourceTex.get());
        if (!bake.sourceFbo->valid()) {
            return false;
        }
    }

    const Rect srcRect = w->frameGeometry().toRect();
    const Rect dstRect(0, 0, kBakeWidth, kBakeHeight);
    if (!bake.sourceFbo->blitFromRenderTarget(renderTarget, viewport, srcRect, dstRect)) {
        return false;
    }

    // Snapshot crisp wallpaper texture once per change for Cinematic Living v2 flow-map advection
    if (m_renderMode == 1) {
        const Rect devRect = viewport.mapToDeviceCoordinatesAligned(w->frameGeometry());
        const QSize wpSize = devRect.size().isEmpty() ? srcRect.size() : devRect.size();
        if (!bake.wallpaperTex || bake.wallpaperTex->size() != wpSize) {
            bake.wallpaperTex = createRgbaTexture(wpSize.width(), wpSize.height(), GL_CLAMP_TO_EDGE);
            if (!bake.wallpaperTex) {
                return false;
            }
            bake.wallpaperFbo = std::make_unique<GLFramebuffer>(bake.wallpaperTex.get());
            if (!bake.wallpaperFbo->valid()) {
                return false;
            }
        }
        if (!bake.wallpaperFbo->blitFromRenderTarget(renderTarget, viewport, srcRect, Rect(QPoint(0, 0), wpSize))) {
            return false;
        }
    }

    // Tiny 128x72 readback (only 36 KB, happens ONCE on wallpaper change)
    QImage srcImg = bake.sourceTex->toImage().convertToFormat(QImage::Format_RGBA8888);
    if (srcImg.width() != kBakeWidth || srcImg.height() != kBakeHeight) {
        srcImg = srcImg.scaled(kBakeWidth, kBakeHeight, Qt::IgnoreAspectRatio, Qt::SmoothTransformation);
    }

    QImage flowImg(kBakeWidth, kBakeHeight, QImage::Format_RGBA8888);
    QImage tangentImg(kBakeWidth, kBakeHeight, QImage::Format_RGBA8888);
    QImage gradLutImg(kGradLutWidth, 1, QImage::Format_RGBA8888);

    // Check ~/.cache/wallpapermist/ for a pre-baked flow field matching this wallpaper + borderDepth
    const uint64_t imgHash = wm_hash_bytes(srcImg.constBits(), static_cast<size_t>(srcImg.sizeInBytes()));
    const QString cacheDir = QStandardPaths::writableLocation(QStandardPaths::GenericCacheLocation)
        + QStringLiteral("/wallpapermist");
    const QString cachePath = cacheDir + QStringLiteral("/flow_%1_%2.bin")
        .arg(QString::number(imgHash, 16))
        .arg(static_cast<int>(m_borderDepth * 100.0f));
    const QString tangCachePath = cacheDir + QStringLiteral("/tang_v2_%1.bin")
        .arg(QString::number(imgHash, 16));
    const qint64 expectedBytes = static_cast<qint64>(kBakeWidth * kBakeHeight * 4);

    bool loadedFromCache = false;
    QFile cacheFile(cachePath);
    if (cacheFile.open(QIODevice::ReadOnly) && cacheFile.size() == expectedBytes) {
        const qint64 n = cacheFile.read(reinterpret_cast<char *>(flowImg.bits()), expectedBytes);
        loadedFromCache = (n == expectedBytes);
    }

    if (!loadedFromCache) {
        const int rcFlow = wm_bake_contour_flow(
            srcImg.constBits(),
            static_cast<uint32_t>(kBakeWidth),
            static_cast<uint32_t>(kBakeHeight),
            m_borderDepth,
            flowImg.bits());
        if (rcFlow != 0) {
            return false;
        }
        QDir().mkpath(cacheDir);
        QFile outCache(cachePath);
        if (outCache.open(QIODevice::WriteOnly)) {
            outCache.write(reinterpret_cast<const char *>(flowImg.constBits()), expectedBytes);
        }
    }

    bool tangLoaded = false;
    QFile tangFile(tangCachePath);
    if (tangFile.open(QIODevice::ReadOnly) && tangFile.size() == expectedBytes) {
        tangLoaded = (tangFile.read(reinterpret_cast<char *>(tangentImg.bits()), expectedBytes) == expectedBytes);
    }
    if (!tangLoaded) {
        const int rcTang = wm_bake_tangent_flow(
            srcImg.constBits(),
            static_cast<uint32_t>(kBakeWidth),
            static_cast<uint32_t>(kBakeHeight),
            tangentImg.bits());
        if (rcTang != 0) {
            return false;
        }
        QDir().mkpath(cacheDir);
        QFile outTang(tangCachePath);
        if (outTang.open(QIODevice::WriteOnly)) {
            outTang.write(reinterpret_cast<const char *>(tangentImg.constBits()), expectedBytes);
        }
    }

    const int rcLut = wm_generate_gradient_lut(
        srcImg.constBits(),
        static_cast<uint32_t>(kBakeWidth),
        static_cast<uint32_t>(kBakeHeight),
        m_palettePreset,
        m_useFixedPalette ? 1 : 0,
        m_harmonize,
        gradLutImg.bits(),
        static_cast<uint32_t>(kGradLutWidth));

    if (rcLut != 0) {
        return false;
    }

    bake.flowFieldTex = GLTexture::upload(flowImg);
    bake.tangentFlowTex = GLTexture::upload(tangentImg);
    bake.gradientLutTex = GLTexture::upload(gradLutImg);
    if (!bake.flowFieldTex || !bake.tangentFlowTex || !bake.gradientLutTex) {
        return false;
    }
    bake.flowFieldTex->setFilter(GL_LINEAR);
    bake.flowFieldTex->setWrapMode(GL_CLAMP_TO_EDGE);
    bake.tangentFlowTex->setFilter(GL_LINEAR);
    bake.tangentFlowTex->setWrapMode(GL_CLAMP_TO_EDGE);
    bake.gradientLutTex->setFilter(GL_LINEAR);
    bake.gradientLutTex->setWrapMode(GL_REPEAT);

    bake.baked = true;
    bake.needsBake = false;
    bake.requestedFullRepaint = false;
    return true;
}

void WallpaperMistEffect::drawWaveOverlay(const RenderTarget &renderTarget,
                                          const RenderViewport &viewport,
                                          EffectWindow *w,
                                          const Region &deviceRegion,
                                          const ScreenBake &bake)
{
    if (!bake.baked || !bake.flowFieldTex || !bake.gradientLutTex) {
        return;
    }

    const RectF logicalGeo = w->frameGeometry();
    if (logicalGeo.width() <= 1.0 || logicalGeo.height() <= 1.0) {
        return;
    }

    QMatrix4x4 mvp = viewport.projectionMatrix();
    mvp.translate(static_cast<float>(logicalGeo.x()), static_cast<float>(logicalGeo.y()), 0.0f);
    mvp.scale(static_cast<float>(logicalGeo.width()), static_cast<float>(logicalGeo.height()), 1.0f);

    const float phase = static_cast<float>(bake.phase);
    const QVector2D timeVec(std::cos(phase), std::sin(phase));
    const float gradShift = static_cast<float>(std::fmod(phase * 0.08, 1.0));
    const float breath = 0.92f + 0.08f * std::sin(phase * 0.5f);

    const QVector4D params(m_waveOpacity, m_edgeStrength, breath, gradShift);
    const QVector2D matteParams(0.0f, 0.0f);

    // Subtle cursor light-breathing on empty desktop
    const QPointF curPos = Effect::cursorPos();
    const float curU = static_cast<float>((curPos.x() - logicalGeo.x()) / logicalGeo.width());
    const float curV = static_cast<float>((curPos.y() - logicalGeo.y()) / logicalGeo.height());
    const float aspect = static_cast<float>(logicalGeo.width() / std::max(1.0, logicalGeo.height()));
    const QVector4D cursorUniform(curU, curV, m_cursorGlow, aspect);

    const bool useLiving = (m_renderMode == 1 && bake.wallpaperTex && bake.tangentFlowTex && m_livingShader);

    const bool wasBlend = glIsEnabled(GL_BLEND);
    const bool wasScissor = glIsEnabled(GL_SCISSOR_TEST);
    if (useLiving) {
        glDisable(GL_BLEND);
    } else {
        glEnable(GL_BLEND);
        // Screen blending: waves bring soft living LIGHT and never darken the wallpaper
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_COLOR);
    }

    const int targetHeight = renderTarget.transformedSize().height();

    GLShader *targetShader = useLiving ? m_livingShader.get() : m_runtimeShader.get();
    ShaderBinder binder(targetShader);
    GLShader *sh = binder.shader();
    sh->setUniform(GLShader::Mat4Uniform::ModelViewProjectionMatrix, mvp);
    sh->setUniform("u_flowField", 0);
    sh->setUniform("u_gradientLut", 1);
    sh->setUniform("u_timeVec", timeVec);
    sh->setUniform("u_params", params);
    sh->setUniform("u_matteParams", matteParams);
    sh->setUniform("u_cursor", cursorUniform);

    glActiveTexture(GL_TEXTURE0);
    bake.flowFieldTex->bind();
    glActiveTexture(GL_TEXTURE1);
    bake.gradientLutTex->bind();

    if (useLiving) {
        const float flowPhase = static_cast<float>(std::fmod(phase / (2.0 * std::numbers::pi), 1.0));
        sh->setUniform("u_flowPhase", flowPhase < 0.0f ? flowPhase + 1.0f : flowPhase);
        sh->setUniform("u_wallpaperTex", 2);
        sh->setUniform("u_tangentFlow", 3);
        glActiveTexture(GL_TEXTURE2);
        bake.wallpaperTex->bind();
        glActiveTexture(GL_TEXTURE3);
        bake.tangentFlowTex->bind();
    }

    if (!deviceRegion.isEmpty()) {
        glEnable(GL_SCISSOR_TEST);
        const Region targetRegion = viewport.mapToRenderTarget(deviceRegion);
        for (const Rect &r : targetRegion.rects()) {
            const int sx = r.x();
            const int sy = targetHeight - (r.y() + r.height());
            glScissor(sx, sy, r.width(), r.height());
            m_quadVbo->render(GL_TRIANGLES);
        }
    } else {
        m_quadVbo->render(GL_TRIANGLES);
    }

    if (useLiving) {
        glActiveTexture(GL_TEXTURE3);
        bake.tangentFlowTex->unbind();
        glActiveTexture(GL_TEXTURE2);
        bake.wallpaperTex->unbind();
    }
    glActiveTexture(GL_TEXTURE1);
    bake.gradientLutTex->unbind();
    glActiveTexture(GL_TEXTURE0);
    bake.flowFieldTex->unbind();

    if (!wasScissor) {
        glDisable(GL_SCISSOR_TEST);
    }
    if (!wasBlend) {
        glDisable(GL_BLEND);
    }
}

bool WallpaperMistEffect::drawWindow(const RenderTarget &renderTarget,
                                     const RenderViewport &viewport,
                                     EffectWindow *w,
                                     int mask,
                                     const Region &deviceRegion,
                                     WindowPaintData &data)
{
    if (!w || !w->isDesktop()) {
        return effects->drawWindow(renderTarget, viewport, w, mask, deviceRegion, data);
    }

    if (!effects->drawWindow(renderTarget, viewport, w, mask, deviceRegion, data)) {
        return false;
    }

    if (!effects->isOpenGLCompositing() || !ensureResources()) {
        return true;
    }

    ScreenBake &bake = getOrCreateBake(w);

    if (bake.needsBake) {
        const Rect fullDeviceRect = viewport.mapToDeviceCoordinatesAligned(w->frameGeometry());
        const bool coversFull = deviceRegion.contains(fullDeviceRect) || deviceRegion.boundingRect() == fullDeviceRect;
        if (coversFull) {
            bakeWallpaperViaRust(renderTarget, viewport, w, bake);
        } else if (!bake.requestedFullRepaint) {
            bake.requestedFullRepaint = true;
            effects->addRepaint(w->frameGeometry());
        }
    }

    if (bake.baked && m_waveOpacity > 0.001f) {
        drawWaveOverlay(renderTarget, viewport, w, deviceRegion, bake);
    }

    return true;
}

} // namespace KWin
