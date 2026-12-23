"""Local CPU unit tests for Iteration 3 optimizations (Lab color transfer, prompt overlap, norm balance)."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.color_transfer import (  # noqa: E402
    boundary_ring_lab_match,
    lab_to_rgb,
    laplacian_pyramid_blend,
    localized_boundary_lab_match,
    reinhard_lab_transfer,
    rgb_to_lab,
    soft_palette_anchor,
)
from dreamwarp.director import StoryDirector  # noqa: E402
from dreamwarp.if_anagrams import DEFAULT_NEGATIVE_PROMPT as IF_NEG_PROMPT, _balance_guidance_deltas  # noqa: E402
from dreamwarp.scorer import CLIPScorer  # noqa: E402
from dreamwarp.sdxl_zoom import (  # noqa: E402
    DEFAULT_NEGATIVE_PROMPT as SDXL_NEG_PROMPT,
    compute_safe_outpaint_radii,
    detect_border_frame_inset,
)


def verify_color_transfer() -> None:
    rng = np.random.default_rng(7)
    arr = rng.integers(30, 220, size=(64, 64, 3), dtype=np.uint8)
    rec = lab_to_rgb(rgb_to_lab(arr))
    roundtrip_err = int(np.abs(arr.astype(np.int32) - rec.astype(np.int32)).max())
    assert roundtrip_err <= 2, f"Lab roundtrip error too high: {roundtrip_err}"

    src = Image.fromarray(np.full((64, 64, 3), [180, 120, 80], dtype=np.uint8))
    ref = Image.fromarray(np.full((64, 64, 3), [60, 130, 200], dtype=np.uint8))
    matched = reinhard_lab_transfer(src, ref, alpha=1.0)
    m_arr = np.asarray(matched, dtype=np.float32)
    dist_before = np.linalg.norm(np.array([180, 120, 80]) - np.array([60, 130, 200]))
    dist_after = np.linalg.norm(m_arr.mean(axis=(0, 1)) - np.array([60, 130, 200]))
    assert dist_after < dist_before * 0.2, f"Color transfer failed to shift toward ref: {dist_before} -> {dist_after}"
    print(f"[PASS] CIE Lab roundtrip max_err={roundtrip_err}, color_dist {dist_before:.1f} -> {dist_after:.1f}")


def verify_prompt_overlap() -> None:
    ov_bad = StoryDirector.audit_prompt_overlap(
        "an oil painting of a mountain cabin in autumn woods",
        "an oil painting of a majestic owl perched in autumn woods",
    )
    ov_good = StoryDirector.audit_prompt_overlap(
        "an oil painting of a cozy wooden cabin on snowy hills",
        "an oil painting of a baroque owl portrait on dark starry night",
    )
    assert ov_bad > 0.20 and ov_good < ov_bad
    ov_dup = StoryDirector.audit_prompt_overlap(
        "an oil painting of inverted vines hanging with glowing pocket watches",
        "an oil painting of vines hanging with glowing pocket watches in greenhouse",
    )
    assert ov_dup > 0.48, f"Expected high overlap > 0.48, got {ov_dup}"
    print(f"[PASS] Prompt overlap audit: dup={ov_dup:.2f} > bad={ov_bad:.2f} > good={ov_good:.2f}")


def verify_norm_balance() -> None:
    d0 = torch.ones((1, 3, 16, 16)) * 2.0
    d1 = torch.ones((1, 3, 16, 16)) * 0.5
    b0, b1 = _balance_guidance_deltas([d0, d1])
    n0, n1 = float(b0.norm().item()), float(b1.norm().item())
    ratio_before = float(d0.norm().item() / d1.norm().item())
    ratio_after = n0 / n1
    assert ratio_after < ratio_before, f"Norm balance did not reduce skew: {ratio_before} -> {ratio_after}"
    print(f"[PASS] Guidance norm balance ratio {ratio_before:.2f} -> {ratio_after:.2f}")


def verify_m2_seam_helpers() -> None:
    rng = np.random.default_rng(13)
    in_arr = rng.integers(80, 200, size=(512, 512, 3), dtype=np.uint8)
    out_arr = rng.integers(10, 90, size=(1024, 1024, 3), dtype=np.uint8)
    in_pil = Image.fromarray(in_arr)
    out_pil = Image.fromarray(out_arr)

    matched = boundary_ring_lab_match(out_pil, in_pil, alpha=1.0)
    assert matched.size == (1024, 1024)
    m_arr = np.asarray(matched, dtype=np.float32)
    dist_before = abs(float(out_arr.mean()) - float(in_arr.mean()))
    dist_after = abs(float(m_arr.mean()) - float(in_arr.mean()))
    assert dist_after < dist_before * 0.35, f"Boundary ring match did not align luminance: {dist_before} -> {dist_after}"

    a_pil = Image.fromarray(rng.integers(20, 230, size=(256, 256, 3), dtype=np.uint8))
    b_pil = Image.fromarray(rng.integers(20, 230, size=(256, 256, 3), dtype=np.uint8))
    rec_a = laplacian_pyramid_blend(a_pil, b_pil, np.ones((256, 256), dtype=np.float32), levels=6)
    rec_b = laplacian_pyramid_blend(a_pil, b_pil, np.zeros((256, 256), dtype=np.float32), levels=6)
    err_a = int(np.abs(np.asarray(a_pil, dtype=np.int32) - np.asarray(rec_a, dtype=np.int32)).max())
    err_b = int(np.abs(np.asarray(b_pil, dtype=np.int32) - np.asarray(rec_b, dtype=np.int32)).max())
    assert err_a <= 1 and err_b <= 1, f"Laplacian pyramid identity failed: err_a={err_a}, err_b={err_b}"
    print(f"[PASS] M2 helpers: ring_dist {dist_before:.1f} -> {dist_after:.1f}, lap_pyr_id_err=({err_a}, {err_b})")


def verify_anatomy_safety() -> None:
    err_slice = StoryDirector.audit_core_human_safety("quad_swap", "an oil painting of a boy climbing stairs")
    assert err_slice is not None and "quad_swap" in err_slice
    err_unframed = StoryDirector.audit_core_human_safety("rotate180", "an oil painting of a man standing in fog")
    assert err_unframed is not None and "framing" in err_unframed
    ok_bust = StoryDirector.audit_core_human_safety(
        "rotate180", "an oil painting of a centered bust portrait of an old sailor"
    )
    assert ok_bust is None, f"Unexpected error for safe bust portrait: {ok_bust}"
    ok_obj = StoryDirector.audit_core_human_safety(
        "quad_swap", "an oil painting of antique brass gears and glowing lanterns"
    )
    assert ok_obj is None, f"Unexpected error for object-only core prompt: {ok_obj}"
    assert "cropped head" in IF_NEG_PROMPT and "cropped head" in SDXL_NEG_PROMPT
    scored = CLIPScorer.anagram_selection_score(
        [[28.0, 12.0], [11.0, 29.0]],
        realism_reports=[
            {"penalty": 3.5, "neon_ratio": 0.01, "anchor_gap": 3.0, "anatomy_penalty": 3.5},
            {"penalty": 0.0, "neon_ratio": 0.01, "anchor_gap": 3.0, "anatomy_penalty": 0.0},
        ],
    )
    assert scored["max_anatomy_penalty"] == 3.5
    print("[PASS] Anatomy safety guardrails & scorer propagation verified")


def verify_outpaint_frame_inset() -> None:
    grad = np.linspace(40, 200, 512, dtype=np.uint8)[:, None]
    grad_img = Image.fromarray(np.repeat(np.repeat(grad, 512, axis=1)[..., None], 3, axis=2))
    r_disk0, r_freeze0, r_keep0, inset0 = compute_safe_outpaint_radii(grad_img)
    assert inset0 == 0, f"False positive frame inset on clean gradient: {inset0}"
    assert r_keep0 == 182 and r_freeze0 == 176 and r_disk0 == 224

    framed = np.full((512, 512, 3), [50, 110, 210], dtype=np.uint8)
    framed[:48, :, :] = [195, 165, 110]
    framed[48:61, :, :] = [20, 22, 26]
    framed[-48:, :, :] = [195, 165, 110]
    framed[-61:-48, :, :] = [20, 22, 26]
    framed_img = Image.fromarray(framed)
    r_disk1, r_freeze1, r_keep1, inset1 = compute_safe_outpaint_radii(framed_img)
    assert inset1 >= 50, f"Expected frame inset >= 50, got {inset1}"
    assert (256 - r_keep1) >= 61, f"keep_mask still overlaps frame bar: 256-r_keep1={256 - r_keep1}"

    real_s5 = ROOT / "outputs" / "stories" / "lighthouse_keeper_v8" / "stage_5.png"
    real_msg = ""
    if real_s5.exists():
        s5_512 = Image.open(real_s5).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
        _, _, r_keep_real, inset_real = compute_safe_outpaint_radii(s5_512)
        assert inset_real >= 45, f"Expected real stage_5 inset >= 45, got {inset_real}"
        assert r_keep_real <= 182
        real_msg = f", stage_5.png inset={inset_real}px keep_r={r_keep_real}"
    print(f"[PASS] Outpaint frame inset verified: clean=0px(keep={r_keep0}), framed={inset1}px(keep={r_keep1}){real_msg}")


def verify_soft_palette_anchor() -> None:
    src = Image.fromarray(np.full((64, 64, 3), [70, 150, 210], dtype=np.uint8))
    ref = Image.fromarray(np.full((64, 64, 3), [210, 140, 80], dtype=np.uint8))
    anchored = soft_palette_anchor(src, ref, alpha_l=0.14, alpha_ab=0.32)
    src_lab = rgb_to_lab(np.asarray(src))
    ref_lab = rgb_to_lab(np.asarray(ref))
    anc_lab = rgb_to_lab(np.asarray(anchored))
    ab_before = float(np.linalg.norm(src_lab[..., 1:].mean(axis=(0, 1)) - ref_lab[..., 1:].mean(axis=(0, 1))))
    ab_after = float(np.linalg.norm(anc_lab[..., 1:].mean(axis=(0, 1)) - ref_lab[..., 1:].mean(axis=(0, 1))))
    assert ab_after < ab_before * 0.80, f"soft_palette_anchor did not pull chrominance: {ab_before:.1f} -> {ab_after:.1f}"
    print(f"[PASS] soft_palette_anchor verified: chroma_dist {ab_before:.1f} -> {ab_after:.1f}")


def verify_tree_storyboard_validation() -> None:
    mock_tree = {
        "id": "mock_tree",
        "title": "Mock Tree",
        "story_input": "Mock story",
        "causal_props": ["glass rose dome"],
        "stages": [
            {
                "label": "S0",
                "subtitle": "起点",
                "narrative_role": "setup_action",
                "narration_beats": ["第一句台词。", "第二句台词。"],
                "prompt": "a tiny figure holding a glass rose dome on a pastel terrace with golden volcanoes",
            },
            {
                "label": "S1",
                "subtitle": "玫瑰",
                "narrative_role": "core_trigger",
                "prompt": "a glowing coral-red rose inside a glass dome on an ivory pedestal",
            },
            {
                "label": "S2",
                "subtitle": "飞鸟",
                "narrative_role": "core_metamorphosis",
                "prompt": "white origami birds soaring upward above lavender cloud arches and turquoise sky",
            },
            {
                "label": "S3",
                "subtitle": "沙漠十字路口",
                "narrative_role": "resolution_action",
                "prompt": "a tiny figure standing beside a desert sandstone well and sunlit wheat terrace holding a glass rose dome",
            },
        ],
        "transitions": [
            {"type": "zoom_in", "scale": 2.0, "center": [0.5, 0.5]},
            {"type": "rotate180", "core": 1, "lock_op": True},
            {"type": "zoom_out", "scale": 2.0, "center": [0.5, 0.5]},
        ],
        "branches": [
            {
                "id": "fox",
                "fork_stage": 3,
                "choice_label": "走向麦田",
                "region": [0.28, 0.55],
                "stages": [
                    {
                        "label": "B1",
                        "subtitle": "麦田",
                        "narrative_role": "core_trigger",
                        "prompt": "tall sunlit golden wheat stalks swaying in warm amber breeze",
                    },
                    {
                        "label": "B2",
                        "subtitle": "狐狸",
                        "narrative_role": "core_metamorphosis",
                        "prompt": "a curled copper fox resting beside pastel stone steps under lavender twilight",
                    },
                ],
                "transitions": [
                    {"type": "transition", "transition_name": "ot_particles"},
                    {"type": "transpose", "lock_op": True},
                ],
            }
        ],
    }
    StoryDirector.validate_storyboard(mock_tree, require_narrative_metadata=True)

    bad_tree = json.loads(json.dumps(mock_tree))
    bad_tree["branches"][0]["fork_stage"] = 99
    try:
        StoryDirector.validate_storyboard(bad_tree, require_narrative_metadata=True)
        raise AssertionError("Expected invalid fork_stage to raise ValueError")
    except ValueError:
        pass

    # Standalone + transition in trunk + consecutive zoom_out guard
    standalone_trunk = json.loads(json.dumps(mock_tree))
    standalone_trunk["stages"].append(
        {
            "label": "S4",
            "subtitle": "重返玫瑰",
            "narrative_role": "resolution_action",
            "generation": "standalone",
            "prompt": "a tiny figure in a golden scarf holding a glowing glass rose dome on a starry pastel asteroid",
        }
    )
    standalone_trunk["transitions"].append({"type": "transition", "transition_name": "ot_particles"})
    StoryDirector.validate_storyboard(standalone_trunk, require_narrative_metadata=True)

    consec_zoom = json.loads(json.dumps(mock_tree))
    consec_zoom["branches"][0]["fork_stage"] = 3
    consec_zoom["branches"][0]["transitions"] = [
        {"type": "zoom_out", "scale": 2.0, "center": [0.5, 0.5]},
        {"type": "zoom_out", "scale": 2.0, "center": [0.5, 0.5]},
    ]
    try:
        StoryDirector.validate_storyboard(consec_zoom, require_narrative_metadata=True)
        raise AssertionError("Expected consecutive zoom_out into branch to raise ValueError")
    except ValueError:
        pass
    print("[PASS] Tree storyboard, standalone routing & consecutive zoom_out guard verified")


def verify_localized_lab_and_v5_schemas() -> None:
    # 1. Localized Lab match aligns seam near center while leaving outer corners un-hijacked
    outer = Image.fromarray(np.full((512, 512, 3), [30, 80, 190], dtype=np.uint8))
    inner = Image.fromarray(np.full((256, 256, 3), [220, 170, 80], dtype=np.uint8))
    loc = localized_boundary_lab_match(
        outer, inner, center_xy=(0.5, 0.5), patch_size=192, r_in=145.0, r_out=220.0, alpha_l=0.8, alpha_ab=0.8, falloff_sigma=45.0
    )
    loc_arr = np.asarray(loc, dtype=np.float32)
    seam_px = loc_arr[256, 256 + 70]
    corner_px = loc_arr[10, 10]
    assert seam_px[0] > 90.0, f"Seam did not warm up toward inner patch: {seam_px}"
    assert abs(float(corner_px[0]) - 30.0) < 4.0, f"Outer corner was color-hijacked: {corner_px}"

    # 2. 3-view K=3 storyboard + multi_portal spatial tree validation
    tri_sb = {
        "id": "mock_tri",
        "title": "Mock Tri",
        "story_input": "Mock",
        "causal_props": ["sundial"],
        "stages": [
            {"label": "S0", "subtitle": "起", "narrative_role": "setup_action", "prompt": "a tiny scholar beside an ivory sundial on a sunlit cliff terrace"},
            {"label": "S1", "subtitle": "日晷", "narrative_role": "core_trigger", "prompt": "a bright ivory geometric sundial monument under sunlit clouds"},
            {"label": "S2", "subtitle": "帆船", "narrative_role": "core_metamorphosis", "prompt": "a white pastel sailing galleon crossing turquoise ocean waves"},
            {"label": "S3", "subtitle": "星船", "narrative_role": "core_metamorphosis", "prompt": "a midnight indigo celestial lantern ship glowing with golden starlight"},
            {"label": "S4", "subtitle": "终", "narrative_role": "resolution_action", "prompt": "a vast midnight observatory balcony framing the lantern ship and scholar beside a sundial"},
        ],
        "transitions": [
            {"type": "zoom_in", "scale": 2.8, "center": [0.6, 0.5]},
            {"type": "rotate180", "lock_op": True},
            {"type": "luma_invert", "lock_op": True},
            {"type": "zoom_out", "scale": 2.8, "center": [0.36, 0.54]},
        ],
    }
    StoryDirector.validate_storyboard(tri_sb, require_narrative_metadata=True)
    print("[PASS] Localized radial Lab match (zero outer hijack) & K=3 schema verified")


def verify_director_studio_backend() -> None:
    import json
    from pathlib import Path
    from dreamwarp.director import StoryDirector

    opts = StoryDirector.get_director_options()
    assert len(opts["style_presets"]) >= 6
    assert "k3" in opts["core_modes"]
    root = Path(__file__).resolve().parent.parent
    for slug in ("little_prince_v5_spatial_tree", "tri_view_chronos_observatory_v5"):
        sb = json.loads((root / "outputs" / "stories" / slug / "storyboard.json").read_text(encoding="utf-8"))
        rep = StoryDirector.audit_storyboard_report(sb)
        assert rep["valid"], f"{slug} failed audit: {rep['error']}"
        assert len(rep["core_audits"]) >= 1
    print("[PASS] Director Studio options & storyboard audit verified")


if __name__ == "__main__":
    import json

    verify_color_transfer()
    verify_m2_seam_helpers()
    verify_prompt_overlap()
    verify_norm_balance()
    verify_anatomy_safety()
    verify_outpaint_frame_inset()
    verify_soft_palette_anchor()
    verify_tree_storyboard_validation()
    verify_localized_lab_and_v5_schemas()
    verify_director_studio_backend()
    print("ALL ITERATION 3 UNIT TESTS PASSED.")
