use std::f32::consts::TAU;
use std::slice;

/// Preset 0 — Lavender-Aqua (default): periwinkle -> soft lavender -> glacier -> aqua
const PRESET_LAVENDER: [[f32; 3]; 4] = [
    [93.0 / 255.0, 123.0 / 255.0, 224.0 / 255.0],  // #5D7BE0
    [180.0 / 255.0, 140.0 / 255.0, 224.0 / 255.0], // #B48CE0
    [184.0 / 255.0, 234.0 / 255.0, 244.0 / 255.0], // #B8EAF4
    [82.0 / 255.0, 184.0 / 255.0, 200.0 / 255.0],  // #52B8C8
];

/// Preset 1 — Aurora: deep indigo -> emerald -> mint light -> cyan-blue
const PRESET_AURORA: [[f32; 3]; 4] = [
    [72.0 / 255.0, 102.0 / 255.0, 210.0 / 255.0],  // #4866D2
    [68.0 / 255.0, 200.0 / 255.0, 168.0 / 255.0],  // #44C8A8
    [188.0 / 255.0, 242.0 / 255.0, 228.0 / 255.0], // #BCF2E4
    [88.0 / 255.0, 164.0 / 255.0, 224.0 / 255.0],  // #58A4E0
];

/// Preset 2 — Sunset: plum -> soft rose -> warm peach -> golden mist
const PRESET_SUNSET: [[f32; 3]; 4] = [
    [122.0 / 255.0, 96.0 / 255.0, 178.0 / 255.0],  // #7A60B2
    [224.0 / 255.0, 134.0 / 255.0, 168.0 / 255.0], // #E086A8
    [246.0 / 255.0, 198.0 / 255.0, 172.0 / 255.0], // #F6C6AC
    [214.0 / 255.0, 148.0 / 255.0, 196.0 / 255.0], // #D694C4
];

fn preset_stops(preset: i32) -> [[f32; 3]; 4] {
    match preset {
        1 => PRESET_AURORA,
        2 => PRESET_SUNSET,
        _ => PRESET_LAVENDER,
    }
}

/// Fast deterministic 64-bit FNV-1a hash for disk-caching baked flow maps.
#[no_mangle]
pub extern "C" fn wm_hash_bytes(data: *const u8, len: usize) -> u64 {
    if data.is_null() || len == 0 {
        return 0;
    }
    let slice = unsafe { slice::from_raw_parts(data, len) };
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in slice {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

#[inline]
fn lerp(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

#[inline]
fn lerp3(a: [f32; 3], b: [f32; 3], t: f32) -> [f32; 3] {
    [
        lerp(a[0], b[0], t),
        lerp(a[1], b[1], t),
        lerp(a[2], b[2], t),
    ]
}

#[inline]
fn clamp01(v: f32) -> f32 {
    v.clamp(0.0, 1.0)
}

#[inline]
fn smoothstep(e0: f32, e1: f32, x: f32) -> f32 {
    let t = clamp01((x - e0) / (e1 - e0));
    t * t * (3.0 - 2.0 * t)
}

#[inline]
fn to_u8(v: f32) -> u8 {
    (clamp01(v) * 255.0 + 0.5) as u8
}

#[inline]
fn luma(c: [f32; 3]) -> f32 {
    c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
}

/// Separable 1D box blur pass for fast smooth luminance & contour extraction.
fn blur_plane(src: &[f32], w: usize, h: usize, radius: usize) -> Vec<f32> {
    if radius == 0 || w == 0 || h == 0 {
        return src.to_vec();
    }
    let mut tmp = vec![0.0f32; w * h];
    let mut dst = vec![0.0f32; w * h];
    let r = radius as isize;
    let norm = 1.0 / (2 * radius + 1) as f32;

    for y in 0..h {
        let row = y * w;
        for x in 0..w {
            let mut sum = 0.0f32;
            for dx in -r..=r {
                let sx = (x as isize + dx).clamp(0, (w - 1) as isize) as usize;
                sum += src[row + sx];
            }
            tmp[row + x] = sum * norm;
        }
    }

    for y in 0..h {
        for x in 0..w {
            let mut sum = 0.0f32;
            for dy in -r..=r {
                let sy = (y as isize + dy).clamp(0, (h - 1) as isize) as usize;
                sum += tmp[sy * w + x];
            }
            dst[y * w + x] = sum * norm;
        }
    }
    dst
}

fn sample_bilin(plane: &[f32], w: usize, h: usize, px: f32, py: f32) -> f32 {
    let cx = px.clamp(0.0, (w as f32 - 1.001).max(0.0));
    let cy = py.clamp(0.0, (h as f32 - 1.001).max(0.0));
    let x0 = cx as usize;
    let y0 = cy as usize;
    let x1 = (x0 + 1).min(w - 1);
    let y1 = (y0 + 1).min(h - 1);
    let fx = cx - x0 as f32;
    let fy = cy - y0 as f32;

    let c00 = plane[y0 * w + x0];
    let c10 = plane[y0 * w + x1];
    let c01 = plane[y1 * w + x0];
    let c11 = plane[y1 * w + x1];

    lerp(lerp(c00, c10, fx), lerp(c01, c11, fx), fy)
}

/// Builds a 4-stop gradient palette using the chosen preset (0=Lavender, 1=Aurora, 2=Sunset, 3=Wallpaper Native).
fn extract_gradient_stops(src_rgba: &[u8], preset: i32, use_fixed: bool, harmonize: f32) -> [[f32; 3]; 4] {
    let ref_stops = preset_stops(preset);
    if use_fixed || src_rgba.len() < 4 {
        return ref_stops;
    }

    let mut s0 = [0.0f32; 3];
    let mut w0 = 0.0f32;
    let mut s1 = [0.0f32; 3];
    let mut w1 = 0.0f32;
    let mut s2 = [0.0f32; 3];
    let mut w2 = 0.0f32;
    let mut s3 = [0.0f32; 3];
    let mut w3 = 0.0f32;

    for px in src_rgba.chunks_exact(4) {
        let c = [
            px[0] as f32 / 255.0,
            px[1] as f32 / 255.0,
            px[2] as f32 / 255.0,
        ];
        let y = luma(c);

        let k0 = smoothstep(0.45, 0.08, y) + 0.01;
        s0[0] += c[0] * k0;
        s0[1] += c[1] * k0;
        s0[2] += c[2] * k0;
        w0 += k0;

        let k1 = clamp01(c[1] * 0.95 - c[0] * 0.55 + 0.15);
        s1[0] += c[0] * k1;
        s1[1] += c[1] * k1;
        s1[2] += c[2] * k1;
        w1 += k1;

        let k2 = clamp01(c[2] - c[1] * 0.45 + 0.15);
        s2[0] += c[0] * k2;
        s2[1] += c[1] * k2;
        s2[2] += c[2] * k2;
        w2 += k2;

        let k3 = smoothstep(0.42, 0.88, y) + 0.01;
        s3[0] += c[0] * k3;
        s3[1] += c[1] * k3;
        s3[2] += c[2] * k3;
        w3 += k3;
    }

    let avg = |sum: [f32; 3], w: f32| -> [f32; 3] {
        let inv = if w > 1e-5 { 1.0 / w } else { 0.0 };
        [sum[0] * inv, sum[1] * inv, sum[2] * inv]
    };

    // Preset 3 = Wallpaper Native (no pull toward preset stops)
    let mix_amt = if preset == 3 {
        0.0
    } else {
        lerp(0.55, 0.96, clamp01(harmonize))
    };

    [
        lerp3(avg(s0, w0), ref_stops[0], mix_amt),
        lerp3(avg(s1, w1), ref_stops[1], mix_amt),
        lerp3(avg(s2, w2), ref_stops[2], mix_amt),
        lerp3(avg(s3, w3), ref_stops[3], mix_amt),
    ]
}

/// Generates a cyclic 256-texel RGBA8 multi-stop luminous gradient LUT.
#[no_mangle]
pub extern "C" fn wm_generate_gradient_lut(
    src_rgba: *const u8,
    src_width: u32,
    src_height: u32,
    preset: i32,
    use_fixed_palette: i32,
    harmonize: f32,
    out_lut_rgba: *mut u8,
    lut_width: u32,
) -> i32 {
    if out_lut_rgba.is_null() || lut_width == 0 {
        return -1;
    }

    let src_slice: &[u8] = if !src_rgba.is_null() && src_width > 0 && src_height > 0 {
        unsafe { slice::from_raw_parts(src_rgba, (src_width * src_height * 4) as usize) }
    } else {
        &[]
    };

    let stops = extract_gradient_stops(src_slice, preset, use_fixed_palette != 0, harmonize);
    let lw = lut_width as usize;
    let out = unsafe { slice::from_raw_parts_mut(out_lut_rgba, lw * 4) };

    for i in 0..lw {
        let t = (i as f32 / lw as f32) * 4.0;
        let seg = (t.floor() as usize) % 4;
        let frac = t - t.floor();
        let s = frac * frac * (3.0 - 2.0 * frac);
        let c = lerp3(stops[seg], stops[(seg + 1) % 4], s);

        let idx = i * 4;
        out[idx] = to_u8(c[0]);
        out[idx + 1] = to_u8(c[1]);
        out[idx + 2] = to_u8(c[2]);
        out[idx + 3] = 255;
    }

    0
}

/// Pre-bakes a SEAM-FREE contour-guided flow field texture (128x72 RGBA8) ONCE on wallpaper change.
///
/// Key fix: Phase is encoded as a continuous unit-circle vector (cos(theta), sin(theta)) in R & G
/// instead of a wrapped scalar — this eliminates ALL GL_LINEAR wrap seams / flickering artifacts!
///
/// Output channels (RGBA8):
///   R: 0.5 + 0.5 * cos(flow_phase * TAU)   (continuous X phase component)
///   G: 0.5 + 0.5 * sin(flow_phase * TAU)   (continuous Y phase component)
///   B: Smooth active contour mask (real light/shadow boundaries + subtle border anchor)
///   A: Smoothed luminance (for balanced velvety blending)
#[no_mangle]
pub extern "C" fn wm_bake_contour_flow(
    src_rgba: *const u8,
    width: u32,
    height: u32,
    border_depth: f32,
    out_flow_rgba: *mut u8,
) -> i32 {
    if src_rgba.is_null() || out_flow_rgba.is_null() || width == 0 || height == 0 {
        return -1;
    }

    let w = width as usize;
    let h = height as usize;
    let n = w * h;
    let src = unsafe { slice::from_raw_parts(src_rgba, n * 4) };
    let out = unsafe { slice::from_raw_parts_mut(out_flow_rgba, n * 4) };

    let mut base_l = vec![0.0f32; n];
    for i in 0..n {
        let p = i * 4;
        base_l[i] = luma([
            src[p] as f32 / 255.0,
            src[p + 1] as f32 / 255.0,
            src[p + 2] as f32 / 255.0,
        ]);
    }

    let l_med = blur_plane(&blur_plane(&base_l, w, h, 3), w, h, 3);
    let l_wide = blur_plane(&blur_plane(&l_med, w, h, 6), w, h, 6);

    let mut tx = vec![0.0f32; n];
    let mut ty = vec![0.0f32; n];
    let mut gmag_norm = vec![0.0f32; n];

    for y in 0..h {
        let ym = y.saturating_sub(1);
        let yp = (y + 1).min(h - 1);
        for x in 0..w {
            let xm = x.saturating_sub(1);
            let xp = (x + 1).min(w - 1);

            let gx = (l_med[y * w + xp] - l_med[y * w + xm]) * 0.5;
            let gy = (l_med[yp * w + x] - l_med[ym * w + x]) * 0.5;
            let mag = (gx * gx + gy * gy).sqrt();
            let idx = y * w + x;

            if mag > 1e-5 {
                tx[idx] = -gy / mag;
                ty[idx] = gx / mag;
            } else {
                tx[idx] = 0.7071;
                ty[idx] = 0.7071;
            }
            // Lower threshold so ALL boundaries & subtle curves catch the gradient waves
            gmag_norm[idx] = smoothstep(0.003, 0.036, mag);
        }
    }

    let contour_soft = blur_plane(&blur_plane(&gmag_norm, w, h, 4), w, h, 4);
    let b_depth = clamp01(border_depth);

    for y in 0..h {
        let v = (y as f32 + 0.5) / h as f32;
        let cy = (v - 0.5) * 2.0;

        for x in 0..w {
            let u = (x as f32 + 0.5) / w as f32;
            let cx = (u - 0.5) * 2.0;
            let idx = y * w + x;

            // Gentle contour-aligned advection along real shapes of the wallpaper
            let mut px = x as f32;
            let mut py = y as f32;
            let mut accum = 0.0f32;
            for _ in 0..8 {
                let stx = sample_bilin(&tx, w, h, px, py);
                let sty = sample_bilin(&ty, w, h, px, py);
                accum += sample_bilin(&l_med, w, h, px, py) * 0.12;
                px += stx * 1.4;
                py += sty * 1.4;
            }

            // Smooth, lower-frequency contour-aligned phase (ZERO wrap artifacts when encoded as cos/sin!)
            let phase = (l_med[idx] * 1.45 + l_wide[idx] * 1.15 + accum * 0.55 + (u * 0.55 + v * 0.40)) * TAU;
            let px_vec = 0.5 + 0.5 * phase.cos();
            let py_vec = 0.5 + 0.5 * phase.sin();

            // Active zone hugs ALL contours across dark, mid, and bright areas + smooth border anchor
            let edge_box = cx.abs().max(cy.abs());
            let radial = ((cx * 0.88).powi(2) + cy.powi(2)).sqrt();
            let border_hint = smoothstep(0.32, 1.05, edge_box * 0.44 + radial * 0.56) * b_depth * 0.72;
            let active = clamp01(contour_soft[idx] * 1.75 + border_hint);

            let o = idx * 4;
            out[o] = to_u8(px_vec);
            out[o + 1] = to_u8(py_vec);
            out[o + 2] = to_u8(active);
            out[o + 3] = to_u8(l_med[idx]);
        }
    }

    0
}

/// Bakes a smoothed tangent flow vector field (128x72 RGBA8) for Cinematic Living v2
/// dual-phase flow-map advection along the real shapes & ridges of the wallpaper.
///
/// Output channels (RGBA8):
///   R: 0.5 + 0.5 * tx   (smoothed unit tangent X)
///   G: 0.5 + 0.5 * ty   (smoothed unit tangent Y)
///   B: Smooth contour zone mask
///   A: Smoothed luminance
#[no_mangle]
pub extern "C" fn wm_bake_tangent_flow(
    src_rgba: *const u8,
    width: u32,
    height: u32,
    out_vec_rgba: *mut u8,
) -> i32 {
    if src_rgba.is_null() || out_vec_rgba.is_null() || width == 0 || height == 0 {
        return -1;
    }

    let w = width as usize;
    let h = height as usize;
    let n = w * h;
    let src = unsafe { slice::from_raw_parts(src_rgba, n * 4) };
    let out = unsafe { slice::from_raw_parts_mut(out_vec_rgba, n * 4) };

    let mut base_l = vec![0.0f32; n];
    for i in 0..n {
        let p = i * 4;
        base_l[i] = luma([
            src[p] as f32 / 255.0,
            src[p + 1] as f32 / 255.0,
            src[p + 2] as f32 / 255.0,
        ]);
    }

    let l_med = blur_plane(&blur_plane(&base_l, w, h, 3), w, h, 3);
    let mut tx = vec![0.0f32; n];
    let mut ty = vec![0.0f32; n];
    let mut gmag_norm = vec![0.0f32; n];

    for y in 0..h {
        let ym = y.saturating_sub(1);
        let yp = (y + 1).min(h - 1);
        for x in 0..w {
            let xm = x.saturating_sub(1);
            let xp = (x + 1).min(w - 1);
            let gx = (l_med[y * w + xp] - l_med[y * w + xm]) * 0.5;
            let gy = (l_med[yp * w + x] - l_med[ym * w + x]) * 0.5;
            let mag = (gx * gx + gy * gy).sqrt();
            let idx = y * w + x;
            if mag > 1e-5 {
                let mut vx = -gy / mag;
                let mut vy = gx / mag;
                // Align all tangents into a consistent forward half-plane (upper-right)
                // so the wallpaper curves smoothly around shapes WITHOUT swirling vortices
                // or 180-degree sign-flip pinches in the center!
                if vx * 0.7071 - vy * 0.7071 < 0.0 {
                    vx = -vx;
                    vy = -vy;
                }
                tx[idx] = vx;
                ty[idx] = vy;
            } else {
                tx[idx] = 0.7071;
                ty[idx] = -0.7071;
            }
            gmag_norm[idx] = smoothstep(0.003, 0.036, mag);
        }
    }

    let tx_s = blur_plane(&blur_plane(&tx, w, h, 4), w, h, 4);
    let ty_s = blur_plane(&blur_plane(&ty, w, h, 4), w, h, 4);
    let cs = blur_plane(&blur_plane(&gmag_norm, w, h, 4), w, h, 4);

    for i in 0..n {
        let len = (tx_s[i] * tx_s[i] + ty_s[i] * ty_s[i]).sqrt().max(1e-5);
        let o = i * 4;
        out[o] = to_u8(0.5 + 0.5 * (tx_s[i] / len));
        out[o + 1] = to_u8(0.5 + 0.5 * (ty_s[i] / len));
        out[o + 2] = to_u8(clamp01(cs[i] * 1.5));
        out[o + 3] = to_u8(l_med[i]);
    }

    0
}
