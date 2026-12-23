"""Unified Data-Driven DreamCompiler: compiles single- or multi-core storyboards via IF + SDXL + CLIP."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Dict, List, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .color_transfer import soft_palette_anchor  # noqa: E402
from .director import HUMAN_SUBJECT_RE, PATCH_SLICING_OPS  # noqa: E402
from .if_anagrams import (
    DEFAULT_NEGATIVE_PROMPT,
    HYBRID_SIGMA_64,
    HYBRID_VIEW_SIGMA_256,
    JIGSAW_PERM_4X4,
    JIGSAW_ROTS_4X4,
    QUAD_PERM_2X2,
    QUAD_ROTS_2X2,
    apply_pixel_transform,
    encode_prompts_cpu,
    gaussian_lowpass,
    run_stage1_pixel_anagrams,
    run_stage2_multiview_sr,
    tensor_to_pil,
)
from .pixel_sr import pil_to_unit_tensor
from .scorer import CLIPScorer

ANAGRAM_OPS = {
    "rotate180",
    "rotate90",
    "flip_v",
    "color_invert",
    "luma_invert",
    "jigsaw",
    "quad_swap",
    "roll_x_half",
    "rgb_cycle",
    "transpose",
    "inner_circle",
    "concentric_rings",
    "hybrid",
}
COLOR_ANAGRAM_OPS = {"color_invert", "luma_invert", "rgb_cycle"}


def verify_core_transition_parity(
    stage_a: Image.Image,
    stage_b: Image.Image,
    transform: str,
    max_mae: float = 1.5,
) -> Tuple[float, float]:
    """Verify T(stage_a) matches stage_b within uint8 quantization tolerance (MAE <= max_mae/255)."""
    t_a = pil_to_unit_tensor(stage_a)
    if transform == "hybrid":
        sigma = HYBRID_VIEW_SIGMA_256 * (t_a.shape[-1] / 256.0)
        pred_pil = tensor_to_pil(gaussian_lowpass(t_a, sigma))
    else:
        pred_pil = tensor_to_pil(apply_pixel_transform(t_a, transform, inverse=False))
    ref_pil = stage_b.convert("RGB").resize(pred_pil.size, Image.Resampling.LANCZOS)
    arr_pred = np.asarray(pred_pil, dtype=np.float32)
    arr_ref = np.asarray(ref_pil, dtype=np.float32)
    diff = np.abs(arr_pred - arr_ref)
    mae = float(diff.mean())
    mx = float(diff.max())
    assert mae <= max_mae, (
        f"Core transition parity check failed for transform='{transform}': "
        f"MAE={mae:.3f}/255 > {max_mae}/255 (Max={mx:.1f}/255)"
    )
    return mae, mx


def _build_webgl_segment(
    tr: Dict[str, Any],
    idx: int,
    s_from: Dict[str, Any],
    s_to: Dict[str, Any],
    story_id: str,
    src_tex: str | None = None,
    dst_tex: str | None = None,
) -> Dict[str, Any]:
    t_type = tr["type"]
    s_tex = src_tex or f"stories/{story_id}/stage_{idx}.png"
    d_tex = dst_tex or f"stories/{story_id}/stage_{idx + 1}.png"
    base: Dict[str, Any] = {
        "title": f"{idx + 1}. {s_from['label']} → {s_to['label']} ({t_type})",
        "subtitle": s_to.get("subtitle", ""),
        "prompt_from": s_from["label"],
        "prompt_to": s_to["label"],
    }
    if s_to.get("action_beat"):
        base["action_beat"] = s_to["action_beat"]
    if s_to.get("narration_beats"):
        base["narration_beats"] = s_to["narration_beats"]
    fb = s_to.get("flashback") or tr.get("flashback")
    if isinstance(fb, dict) and fb.get("image"):
        fb_copy = dict(fb)
        if not str(fb_copy["image"]).startswith("stories/"):
            fb_copy["image"] = f"stories/{story_id}/{fb_copy['image']}"
        base["flashback"] = fb_copy

    if t_type == "transition":
        return {
            **base,
            "type": "transition",
            "transition": tr.get("transition_name", "ot_particles"),
            "texture": s_tex,
            "target_texture": d_tex,
        }
    if t_type in ("zoom_in", "zoom_out", "dual_portal_out", "dual_portal_in"):
        is_in = t_type in ("zoom_in", "dual_portal_in")
        return {
            **base,
            "type": "zoom_in" if is_in else "zoom_out",
            "scale": float(tr.get("scale", 2.0)),
            "center": tr.get("center", [0.5, 0.5]),
            "outer_texture": s_tex if is_in else d_tex,
            "inner_texture": d_tex if is_in else s_tex,
        }
    if t_type == "quad_swap":
        return {
            **base,
            "type": "quad_swap",
            "texture": s_tex,
            "target_texture": d_tex,
            "jigsaw_perm": QUAD_PERM_2X2,
            "jigsaw_rots": QUAD_ROTS_2X2,
        }
    if t_type == "jigsaw":
        return {
            **base,
            "type": "jigsaw",
            "texture": s_tex,
            "target_texture": d_tex,
            "jigsaw_perm": JIGSAW_PERM_4X4,
            "jigsaw_rots": JIGSAW_ROTS_4X4,
        }
    if t_type == "hybrid":
        return {
            **base,
            "type": "warp",
            "warp": "hybrid",
            "strength": HYBRID_VIEW_SIGMA_256,
            "texture": s_tex,
            "target_texture": d_tex,
        }
    strength = math.pi if t_type in ("rotate180", "inner_circle") else (math.pi / 2.0 if t_type == "rotate90" else 1.0)
    warp_name = "rotate180" if t_type in ("rotate180", "rotate90") else t_type
    return {
        **base,
        "type": "warp",
        "warp": warp_name,
        "strength": strength,
        "texture": s_tex,
        "target_texture": d_tex,
    }


def _build_contact_sheet(
    stages: Sequence[Dict[str, Any]],
    transitions: Sequence[Dict[str, Any]],
    stage_imgs: Sequence[Image.Image],
    stage_scores: Sequence[float],
    out_path: Path,
) -> None:
    n = len(stages)
    tile = 256
    cols = 6 if n > 6 else n
    rows = (n + cols - 1) // cols
    row_h = tile + 56
    sheet = Image.new("RGB", (cols * tile, rows * row_h), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for i, (st, img, sc) in enumerate(zip(stages, stage_imgs, stage_scores)):
        r = i // cols
        c = i % cols
        x0 = c * tile
        y0 = r * row_h
        tr_lbl = f" --[{transitions[i]['type']}]->" if i < n - 1 else ""
        draw.text((x0 + 8, y0 + 8), f"S{i}: {st['label'][:22]}", fill=(56, 189, 248), font=font)
        draw.text((x0 + 8, y0 + 24), f"CLIP={sc:.1f}{tr_lbl}", fill=(226, 232, 240), font=font)
        sheet.paste(img.resize((tile, tile), Image.Resampling.LANCZOS), (x0, y0 + 48))

    sheet.save(out_path)


class DreamCompiler:
    """Compiles multiple storyboards (with 1 or more optical illusion cores) in one GPU session."""

    def __init__(self, models_root: str | Path = "~/models", device: str = "cuda") -> None:
        self.models_root = Path(models_root).expanduser()
        self.device = device
        self.t5_dir = self.models_root / "t5-xxl"
        self.if_i_dir = self.models_root / "if-i-xl"
        self.if_ii_dir = self.models_root / "if-ii-m"
        self.sr_dir = self.models_root / "swin2sr-x4"
        self.sdxl_dir = self.models_root / "sdxl-inpaint"
        self.depth_dir = self.models_root / "depth-anything-v2-small"

    def compile_batch(
        self,
        storyboards: Sequence[Dict[str, Any]],
        outputs_root: Path,
        if_seeds: Sequence[int] = (101, 202, 303, 404),
        sdxl_seeds: Sequence[int] = (701, 702),
        t5_cache_name: str = "stage3_t5_embeds.pt",
        enable_pixel_sr: bool = True,
        enable_depth: bool = True,
        enable_color_transfer: bool = True,
        enable_op_tournament: bool = True,
        stage2_top_k: int = 2,
    ) -> List[Dict[str, Any]]:
        stories_dir = outputs_root / "stories"
        stories_dir.mkdir(parents=True, exist_ok=True)

        # Collect ALL optical illusion cores across ALL storyboards (trunk + optional tree branches)
        anagram_indices_map: Dict[str, List[int]] = {}
        branch_anagram_indices_map: Dict[str, Dict[str, List[int]]] = {}
        core_keys: List[str] = []
        core_targets: Dict[str, Tuple[Dict[str, Any], str, str]] = {}
        if_tasks: List[Dict[str, Any]] = []
        all_if_prompts: List[str] = []

        def _enqueue_core(core_key: str, sid: str, idx_val: int, p0: str, p1: str, tr_dict: Dict[str, Any]) -> None:
            core_keys.append(core_key)
            core_targets[core_key] = (tr_dict, p0, p1)
            all_if_prompts.extend([p0, p1])
            op0 = tr_dict["type"]
            lock_op = bool(tr_dict.get("lock_op", False))
            has_human = bool(HUMAN_SUBJECT_RE.search(p0) or HUMAN_SUBJECT_RE.search(p1))
            if lock_op or not enable_op_tournament:
                cand_ops = [op0]
            else:
                if has_human:
                    if op0 == "hybrid":
                        cand_ops = ["hybrid"]
                    elif op0 in COLOR_ANAGRAM_OPS:
                        cand_ops = list(dict.fromkeys([op0, "luma_invert"]))[:2]
                    else:
                        pool = [
                            op for op in [op0, "rotate180", "flip_v", "luma_invert"] if op not in PATCH_SLICING_OPS
                        ]
                        cand_ops = list(dict.fromkeys(pool))[:3] or ["rotate180"]
                    print(
                        f"[Compiler Anatomy Guard] Core {core_key} contains human subject -> "
                        f"restricted tournament ops to {cand_ops}",
                        flush=True,
                    )
                elif op0 == "hybrid":
                    cand_ops = ["hybrid"]
                elif op0 in COLOR_ANAGRAM_OPS:
                    cand_ops = list(dict.fromkeys([op0, "luma_invert", "color_invert"]))[:2]
                else:
                    pool = [op0, "rotate180", "transpose", "quad_swap", "roll_x_half"]
                    cand_ops = list(dict.fromkeys(pool))[:3]

            for op_name in cand_ops:
                if_tasks.append(
                    {
                        "name": f"{core_key}__{op_name}",
                        "core_key": core_key,
                        "story_id": sid,
                        "a_idx": idx_val,
                        "prompts": [p0, p1],
                        "transform": op_name,
                        "seeds": list(if_seeds),
                    }
                )

        for sb in storyboards:
            sid = sb["id"]
            a_list = [i for i, tr in enumerate(sb["transitions"]) if tr["type"] in ANAGRAM_OPS]
            assert len(a_list) >= 1, f"Storyboard {sid} must contain at least one anagram transition"
            anagram_indices_map[sid] = a_list
            for a_idx in a_list:
                _enqueue_core(
                    f"{sid}__core_{a_idx}",
                    sid,
                    a_idx,
                    sb["stages"][a_idx]["prompt"],
                    sb["stages"][a_idx + 1]["prompt"],
                    sb["transitions"][a_idx],
                )
            branch_anagram_indices_map[sid] = {}
            for br in sb.get("branches") or []:
                bid = br["id"]
                b_a_list = [k for k, tr in enumerate(br["transitions"]) if tr["type"] in ANAGRAM_OPS]
                branch_anagram_indices_map[sid][bid] = b_a_list
                for b_idx in b_a_list:
                    _enqueue_core(
                        f"{sid}__branch_{bid}__core_{b_idx}",
                        sid,
                        b_idx,
                        br["stages"][b_idx - 1]["prompt"],
                        br["stages"][b_idx]["prompt"],
                        br["transitions"][b_idx],
                    )

        # Phase A: Batched DeepFloyd IF Stage I (64x64) + Tournament Selection + Stage II (256x256)
        cache_path = outputs_root.parent / "cache" / t5_cache_name
        prompt_embeds = None
        if cache_path.exists():
            import torch

            cached = torch.load(cache_path, map_location="cpu", weights_only=True)
            if "" in cached and DEFAULT_NEGATIVE_PROMPT in cached and all(p in cached for p in all_if_prompts):
                prompt_embeds = cached
                print(f"[Compiler] Loaded cached T5 embeddings from {cache_path}", flush=True)
        if prompt_embeds is None:
            prompt_embeds = encode_prompts_cpu(
                all_if_prompts, self.t5_dir, negative_prompt=DEFAULT_NEGATIVE_PROMPT
            )
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            import torch

            torch.save(prompt_embeds, cache_path)

        candidates_64 = run_stage1_pixel_anagrams(
            tasks=if_tasks,
            prompt_embeds=prompt_embeds,
            if_i_dir=self.if_i_dir,
            device=self.device,
            num_steps=50,
            guidance_scale=10.0,
            negative_prompt=DEFAULT_NEGATIVE_PROMPT,
        )

        scorer = CLIPScorer(device=self.device)
        task_map = {t["name"]: t for t in if_tasks}
        stage2_pool: List[Dict[str, Any]] = []
        if enable_op_tournament:
            by_core_64: Dict[str, List[Tuple[float, Dict[str, Any]]]] = {ck: [] for ck in core_keys}
            for item in candidates_64:
                t_meta = task_map[item["task_name"]]
                op_name = item["transform"]
                x64 = item["img_64"].float()
                v1_64 = (
                    gaussian_lowpass(x64, HYBRID_SIGMA_64)
                    if op_name == "hybrid"
                    else apply_pixel_transform(x64, op_name, inverse=False)
                )
                v0_pil, v1_pil = tensor_to_pil(x64), tensor_to_pil(v1_64)
                sim64 = scorer.score_matrix([v0_pil, v1_pil], item["prompts"])
                r64 = scorer.score_realism([v0_pil, v1_pil])
                m64 = scorer.anagram_selection_score(sim64, realism_reports=r64)
                item["core_key"] = t_meta["core_key"]
                item["stage1_metrics"] = m64
                by_core_64[t_meta["core_key"]].append((m64["total"], item))

            for ck in core_keys:
                ranked = sorted(by_core_64[ck], key=lambda x: x[0], reverse=True)
                picked = [it for _, it in ranked[: max(1, int(stage2_top_k))]]
                stage2_pool.extend(picked)
                summary_str = ", ".join(
                    f"{it['transform']}@{it['seed']}(C={it['stage1_metrics']['concealment']:.2f},"
                    f"neon={it['stage1_metrics']['max_neon_ratio']:.2f},pen={it['stage1_metrics']['realism_penalty']:.2f},tot={sc:.1f})"
                    for sc, it in ranked[:4]
                )
                print(f"[Compiler Tournament 64p] {ck}: {summary_str}", flush=True)
        else:
            for item in candidates_64:
                item["core_key"] = task_map[item["task_name"]]["core_key"]
                stage2_pool.append(item)

        candidates_256 = run_stage2_multiview_sr(
            candidates_64=stage2_pool,
            prompt_embeds=prompt_embeds,
            if_ii_dir=self.if_ii_dir,
            device=self.device,
            num_steps=50,
            guidance_scale=4.0,
            noise_level=250,
            negative_prompt=DEFAULT_NEGATIVE_PROMPT,
        )

        best_if_by_task: Dict[str, Dict[str, Any]] = {}
        used_ops_by_story: Dict[str, Dict[str, int]] = {sb["id"]: {} for sb in storyboards}
        for ck in core_keys:
            group = [c for c in candidates_256 if c.get("core_key") == ck]
            tr_dict, p0, p1 = core_targets[ck]
            prompts = [p0, p1]
            sid = ck.split("__", 1)[0]
            story_op_counts = used_ops_by_story.get(sid, {})
            best_item, best_metrics, best_total = None, None, -1e9
            for item in group:
                sim_mat = scorer.score_matrix([item["canonical_pil"], item["view1_pil"]], prompts)
                r_rep = scorer.score_realism([item["canonical_pil"], item["view1_pil"]])
                metrics = scorer.anagram_selection_score(sim_mat, realism_reports=r_rep)
                div_pen = 2.5 * float(story_op_counts.get(item["transform"], 0))
                adj_total = metrics["total"] - div_pen
                if adj_total > best_total:
                    best_total = adj_total
                    best_item = item
                    best_metrics = metrics
            assert best_item is not None and best_metrics is not None
            story_op_counts[best_item["transform"]] = story_op_counts.get(best_item["transform"], 0) + 1
            best_if_by_task[ck] = {
                "item": best_item,
                "prompts": prompts,
                "transform": best_item["transform"],
                "scores": best_metrics["diag"],
                "metrics": best_metrics,
            }
            tr_dict["type"] = best_item["transform"]
            print(
                f"[Compiler IF 256p] {ck} winner={best_item['transform']}@{best_item['seed']} "
                f"Scores={[round(s, 1) for s in best_metrics['diag']]} "
                f"C={best_metrics['concealment']:.3f} Margin={best_metrics['margin']:.2f} "
                f"neon={best_metrics['max_neon_ratio']:.3f} pen={best_metrics['realism_penalty']:.2f}",
                flush=True,
            )

        # Phase A.5: Symmetric 4x Pixel-Space Super-Resolution (256 -> 1024)
        if enable_pixel_sr and self.sr_dir.exists():
            from .pixel_sr import PixelSuperRes

            sr = PixelSuperRes(model_dir=self.sr_dir, device=self.device)
            try:
                for ck in core_keys:
                    entry = best_if_by_task[ck]
                    old_m = entry["metrics"]
                    canon_1024, view1_1024 = sr.upscale_anagram_pair(
                        entry["item"]["canonical_pil"],
                        entry["transform"],
                    )
                    new_mat = scorer.score_matrix([canon_1024, view1_1024], entry["prompts"])
                    new_r = scorer.score_realism([canon_1024, view1_1024])
                    new_m = scorer.anagram_selection_score(new_mat, realism_reports=new_r)
                    entry["canonical_1024"] = canon_1024
                    entry["view1_1024"] = view1_1024
                    entry["scores"] = new_m["diag"]
                    entry["metrics"] = new_m
                    print(
                        f"[Compiler Swin2SR] {ck}: C {old_m['concealment']:.3f} -> {new_m['concealment']:.3f}, "
                        f"Scores {[round(s, 1) for s in old_m['diag']]} -> {[round(s, 1) for s in new_m['diag']]}",
                        flush=True,
                    )
            finally:
                sr.unload()

        # Phase B: SDXL 1024 Spatial Expansion (Bridges + Backward + Forward)
        from .sdxl_zoom import SDXLInfiniteZoom

        zoomer = SDXLInfiniteZoom(model_dir=self.sdxl_dir)
        summaries: List[Dict[str, Any]] = []

        def _render_sdxl_with_semantic_gate(
            render_fn,
            prompt: str,
            seed_salt: int,
            tag: str,
            min_clip: float = 21.5,
            max_retries: int = 2,
        ) -> Tuple[Image.Image, float]:
            best_cand, best_sc, best_adj = None, -1e9, -1e9
            for s_offset, ls in enumerate(sdxl_seeds):
                cand = render_fn(int(ls) + seed_salt + s_offset)
                sem_sc = scorer.score_pairs([cand], [prompt])[0]
                real_pen = scorer.score_realism([cand])[0]["penalty"]
                adj_sc = sem_sc - 0.8 * real_pen
                if adj_sc > best_adj:
                    best_adj, best_sc, best_cand = adj_sc, sem_sc, cand
            for r_idx in range(1, max_retries + 1):
                if best_sc >= min_clip:
                    break
                retry_seed = int(sdxl_seeds[-1]) + seed_salt + 101 * r_idx
                cand = render_fn(retry_seed)
                sem_sc = scorer.score_pairs([cand], [prompt])[0]
                real_pen = scorer.score_realism([cand])[0]["penalty"]
                adj_sc = sem_sc - 0.8 * real_pen
                print(
                    f"[Compiler Semantic Retry] {tag} try={r_idx} seed={retry_seed} "
                    f"CLIP={sem_sc:.2f} (prev_best={best_sc:.2f})",
                    flush=True,
                )
                if adj_sc > best_adj:
                    best_adj, best_sc, best_cand = adj_sc, sem_sc, cand
            assert best_cand is not None
            return best_cand, best_sc

        for sb in storyboards:
            sid = sb["id"]
            a_list = anagram_indices_map[sid]
            n_stages = len(sb["stages"])
            stage_imgs: List[Image.Image | None] = [None] * n_stages
            stage_scores: List[float] = [0.0] * n_stages
            core_seeds: Dict[int, int] = {}

            for a_idx in a_list:
                best_if = best_if_by_task[f"{sid}__core_{a_idx}"]
                stage_imgs[a_idx] = best_if.get("canonical_1024") or best_if["item"]["canonical_pil"].resize(
                    (1024, 1024), Image.Resampling.LANCZOS
                )
                stage_imgs[a_idx + 1] = best_if.get("view1_1024") or best_if["item"]["view1_pil"].resize(
                    (1024, 1024), Image.Resampling.LANCZOS
                )
                stage_scores[a_idx] = round(best_if["scores"][0], 2)
                stage_scores[a_idx + 1] = round(best_if["scores"][1], 2)
                core_seeds[a_idx] = best_if["item"]["seed"]

            # 1. Resolve standalone stages (and transition destinations not resolved by cores/zoom_in)
            for k in range(n_stages):
                if stage_imgs[k] is not None:
                    continue
                is_standalone = sb["stages"][k].get("generation") == "standalone"
                prev_is_tr = k > 0 and sb["transitions"][k - 1]["type"] == "transition"
                next_is_in = k < n_stages - 1 and sb["transitions"][k]["type"] == "zoom_in"
                if is_standalone or (prev_is_tr and not next_is_in):
                    prompt = sb["stages"][k]["prompt"]
                    cand, sc = _render_sdxl_with_semantic_gate(
                        lambda s, p=prompt: zoomer.generate_scene(prompt=p, seed=s),
                        prompt,
                        seed_salt=k * 41,
                        tag=f"{sid} stage_{k} (standalone)",
                    )
                    stage_imgs[k] = cand
                    stage_scores[k] = round(sc, 2)
                    print(f"[Compiler SDXL Standalone] {sid} stage_{k} CLIP={sc:.2f}", flush=True)

            # 2. Resolve dual_portal stages connecting adjacent resolved stages
            for k in range(1, n_stages - 1):
                if stage_imgs[k] is not None:
                    continue
                t_prev = sb["transitions"][k - 1]
                t_next = sb["transitions"][k]
                if t_prev["type"] == "dual_portal_out" and t_next["type"] == "dual_portal_in":
                    left_img = stage_imgs[k - 1]
                    right_img = stage_imgs[k + 1]
                    assert left_img is not None and right_img is not None
                    prompt = sb["stages"][k]["prompt"]
                    sc_val = float(t_prev.get("scale", 2.4))
                    l_ctr = tuple(t_prev.get("center", [0.28, 0.5]))
                    r_ctr = tuple(t_next.get("center", [0.72, 0.5]))
                    cand, best_sc = _render_sdxl_with_semantic_gate(
                        lambda s, li=left_img, ri=right_img, p=prompt: zoomer.dual_portal_outpaint(
                            li,
                            ri,
                            prompt=p,
                            scale=sc_val,
                            left_center=(float(l_ctr[0]), float(l_ctr[1])),
                            right_center=(float(r_ctr[0]), float(r_ctr[1])),
                            seed=s,
                        ),
                        prompt,
                        seed_salt=k * 29,
                        tag=f"{sid} stage_{k} (dual_portal)",
                    )
                    stage_imgs[k] = cand
                    stage_scores[k] = round(best_sc, 2)
                    print(f"[Compiler SDXL DualPortal] {sid} stage_{k} CLIP={best_sc:.2f}", flush=True)

            # 3. Propagate backward zoom_in & forward zoom_out until all trunk stages are resolved
            changed = True
            while changed:
                changed = False
                for idx in range(n_stages - 2, -1, -1):
                    if stage_imgs[idx] is None and stage_imgs[idx + 1] is not None and sb["transitions"][idx]["type"] == "zoom_in":
                        prompt = sb["stages"][idx]["prompt"]
                        ref_img = stage_imgs[idx + 1]
                        next_op = sb["transitions"][idx + 1]["type"] if idx + 1 < len(sb["transitions"]) else ""
                        is_color_adj = next_op in COLOR_ANAGRAM_OPS
                        cand, best_sc = _render_sdxl_with_semantic_gate(
                            lambda s, r=ref_img, p=prompt, ca=is_color_adj: zoomer.outpaint_layer(
                                r,
                                prompt=p,
                                seed=s,
                                color_match=enable_color_transfer,
                                color_match_alpha_l=0.50 if ca else None,
                                color_match_alpha_ab=0.12 if ca else None,
                                desaturate_ambient=0.55 if ca else 0.0,
                            ),
                            prompt,
                            seed_salt=idx * 17,
                            tag=f"{sid} stage_{idx} (zoom_in)",
                        )
                        stage_imgs[idx] = cand
                        stage_scores[idx] = round(best_sc, 2)
                        changed = True
                        print(f"[Compiler SDXL <-] {sid} stage_{idx} (zoom_in) CLIP={best_sc:.2f}", flush=True)
                for idx in range(n_stages - 1):
                    if stage_imgs[idx + 1] is None and stage_imgs[idx] is not None and sb["transitions"][idx]["type"] == "zoom_out":
                        prompt = sb["stages"][idx + 1]["prompt"]
                        ref_img = stage_imgs[idx]
                        prev_op = sb["transitions"][idx - 1]["type"] if idx > 0 else ""
                        is_color_adj = prev_op in COLOR_ANAGRAM_OPS
                        cand, best_sc = _render_sdxl_with_semantic_gate(
                            lambda s, r=ref_img, p=prompt, ca=is_color_adj: zoomer.outpaint_layer(
                                r,
                                prompt=p,
                                seed=s,
                                color_match=enable_color_transfer,
                                color_match_alpha_l=0.50 if ca else None,
                                color_match_alpha_ab=0.12 if ca else None,
                                desaturate_ambient=0.55 if ca else 0.0,
                            ),
                            prompt,
                            seed_salt=(idx + 5) * 19,
                            tag=f"{sid} stage_{idx + 1} (zoom_out)",
                        )
                        stage_imgs[idx + 1] = cand
                        stage_scores[idx + 1] = round(best_sc, 2)
                        changed = True
                        print(f"[Compiler SDXL ->] {sid} stage_{idx + 1} (zoom_out) CLIP={best_sc:.2f}", flush=True)

            final_imgs = [img for img in stage_imgs if img is not None]
            assert len(final_imgs) == n_stages

            # Gentle Global Palette Anchor across non-core SDXL stages (anchored to S0)
            if enable_color_transfer and not sb.get("skip_palette_anchor"):
                trunk_core_stages = {idx for a_i in a_list for idx in (a_i, a_i + 1)}
                anchor_img = final_imgs[0]
                for k in range(1, n_stages):
                    if k in trunk_core_stages or sb["stages"][k].get("skip_palette_anchor"):
                        continue
                    prev_is_col = sb["transitions"][k - 1]["type"] in COLOR_ANAGRAM_OPS
                    next_is_col = k < n_stages - 1 and sb["transitions"][k]["type"] in COLOR_ANAGRAM_OPS
                    if prev_is_col or next_is_col:
                        continue
                    final_imgs[k] = soft_palette_anchor(final_imgs[k], anchor_img, alpha_l=0.08, alpha_ab=0.18)

            core_parity_mae: Dict[int, float] = {}
            for a_idx in a_list:
                op_used = sb["transitions"][a_idx]["type"]
                p_mae, p_max = verify_core_transition_parity(final_imgs[a_idx], final_imgs[a_idx + 1], op_used)
                core_parity_mae[a_idx] = round(p_mae, 4)
                print(
                    f"[Compiler Parity OK] {sid} core_{a_idx} ({op_used}): "
                    f"MAE={p_mae:.3f}/255 Max={p_max:.1f}/255",
                    flush=True,
                )
            stage_realism = scorer.score_realism(final_imgs)

            # Phase C: Export package
            story_out = stories_dir / sid
            story_out.mkdir(parents=True, exist_ok=True)
            for i, img in enumerate(final_imgs):
                img.save(story_out / f"stage_{i}.png")

            _build_contact_sheet(
                sb["stages"], sb["transitions"], final_imgs, stage_scores, story_out / "contact_sheet.png"
            )

            segments = []
            for idx, tr in enumerate(sb["transitions"]):
                seg = _build_webgl_segment(tr, idx, sb["stages"][idx], sb["stages"][idx + 1], sid)
                if idx in a_list:
                    m = best_if_by_task[f"{sid}__core_{idx}"]["metrics"]
                    seg["confusion_matrix"] = m["matrix"]
                    seg["concealment"] = round(m["concealment"], 4)
                    seg["margin"] = round(m["margin"], 2)
                    seg["realism_penalty"] = round(m["realism_penalty"], 3)
                    seg["max_neon_ratio"] = round(m["max_neon_ratio"], 4)
                    seg["min_anchor_gap"] = round(m["min_anchor_gap"], 2)
                segments.append(seg)

            # Compile optional same-origin tree branches starting from final_imgs[fork_stage]
            branch_summaries: Dict[str, Any] = {}
            branch_seg_ranges: Dict[str, Tuple[int, int]] = {}
            for br in sb.get("branches") or []:
                bid = br["id"]
                fork_stage = int(br["fork_stage"])
                trunk_ref_img = final_imgs[fork_stage]
                trunk_ref_rel = f"stories/{sid}/stage_{fork_stage}.png"
                b_stages = br["stages"]
                b_trans = br["transitions"]
                n_b = len(b_stages)
                b_imgs: List[Image.Image | None] = [None] * n_b
                b_scores: List[float] = [0.0] * n_b
                b_a_list = branch_anagram_indices_map[sid].get(bid, [])

                for b_idx in b_a_list:
                    best_if = best_if_by_task[f"{sid}__branch_{bid}__core_{b_idx}"]
                    b_imgs[b_idx - 1] = best_if.get("canonical_1024") or best_if["item"]["canonical_pil"].resize(
                        (1024, 1024), Image.Resampling.LANCZOS
                    )
                    b_imgs[b_idx] = best_if.get("view1_1024") or best_if["item"]["view1_pil"].resize(
                        (1024, 1024), Image.Resampling.LANCZOS
                    )
                    b_scores[b_idx - 1] = round(best_if["scores"][0], 2)
                    b_scores[b_idx] = round(best_if["scores"][1], 2)

                # Standalone stages inside branch
                for k in range(n_b):
                    if b_imgs[k] is not None:
                        continue
                    is_standalone = b_stages[k].get("generation") == "standalone"
                    is_tr_dst = b_trans[k]["type"] == "transition"
                    next_is_in = k + 1 < n_b and b_trans[k + 1]["type"] == "zoom_in"
                    if is_standalone or (is_tr_dst and not next_is_in):
                        prompt = b_stages[k]["prompt"]
                        cand, best_sc = _render_sdxl_with_semantic_gate(
                            lambda s, p=prompt: zoomer.generate_scene(prompt=p, seed=s),
                            prompt,
                            seed_salt=(k + 7) * 43,
                            tag=f"{sid}/{bid} stage_{k} (standalone)",
                        )
                        b_imgs[k] = cand
                        b_scores[k] = round(best_sc, 2)
                        print(f"[Compiler SDXL Standalone] {sid}/{bid} stage_{k} CLIP={best_sc:.2f}", flush=True)

                # Dual-portal bridges inside branch
                for k in range(n_b - 1):
                    if b_imgs[k] is not None:
                        continue
                    if b_trans[k]["type"] == "dual_portal_out" and b_trans[k + 1]["type"] == "dual_portal_in":
                        left_img = trunk_ref_img if k == 0 else b_imgs[k - 1]
                        right_img = b_imgs[k + 1]
                        assert left_img is not None and right_img is not None
                        prompt = b_stages[k]["prompt"]
                        sc_val = float(b_trans[k].get("scale", 2.4))
                        l_ctr = tuple(b_trans[k].get("center", [0.28, 0.5]))
                        r_ctr = tuple(b_trans[k + 1].get("center", [0.72, 0.5]))
                        cand, best_sc = _render_sdxl_with_semantic_gate(
                            lambda s, li=left_img, ri=right_img, p=prompt: zoomer.dual_portal_outpaint(
                                li,
                                ri,
                                prompt=p,
                                scale=sc_val,
                                left_center=(float(l_ctr[0]), float(l_ctr[1])),
                                right_center=(float(r_ctr[0]), float(r_ctr[1])),
                                seed=s,
                            ),
                            prompt,
                            seed_salt=(k + 11) * 31,
                            tag=f"{sid}/{bid} stage_{k} (dual_portal)",
                        )
                        b_imgs[k] = cand
                        b_scores[k] = round(best_sc, 2)

                # Backward zoom_in & forward zoom_out inside branch
                b_changed = True
                while b_changed:
                    b_changed = False
                    for k in range(n_b - 1, 0, -1):
                        if b_trans[k]["type"] == "zoom_in" and b_imgs[k] is not None and b_imgs[k - 1] is None:
                            prompt = b_stages[k - 1]["prompt"]
                            ref_img = b_imgs[k]
                            next_op = b_trans[k + 1]["type"] if k + 1 < n_b else ""
                            is_color_adj = next_op in COLOR_ANAGRAM_OPS
                            cand, best_sc = _render_sdxl_with_semantic_gate(
                                lambda s, r=ref_img, p=prompt, ca=is_color_adj: zoomer.outpaint_layer(
                                    r,
                                    prompt=p,
                                    seed=s,
                                    color_match=enable_color_transfer,
                                    color_match_alpha_l=0.50 if ca else None,
                                    color_match_alpha_ab=0.12 if ca else None,
                                    desaturate_ambient=0.55 if ca else 0.0,
                                ),
                                prompt,
                                seed_salt=(k + 23) * 17,
                                tag=f"{sid}/{bid} stage_{k - 1} (zoom_in)",
                            )
                            b_imgs[k - 1] = cand
                            b_scores[k - 1] = round(best_sc, 2)
                            b_changed = True
                    for k in range(n_b):
                        if b_imgs[k] is not None:
                            continue
                        if b_trans[k]["type"] != "zoom_out":
                            continue
                        ref_img = trunk_ref_img if k == 0 else b_imgs[k - 1]
                        if ref_img is None:
                            continue
                        prompt = b_stages[k]["prompt"]
                        prev_op = b_trans[k - 1]["type"] if k > 0 else ""
                        is_color_adj = prev_op in COLOR_ANAGRAM_OPS
                        cand, best_sc = _render_sdxl_with_semantic_gate(
                            lambda s, r=ref_img, p=prompt, ca=is_color_adj: zoomer.outpaint_layer(
                                r,
                                prompt=p,
                                seed=s,
                                color_match=enable_color_transfer,
                                color_match_alpha_l=0.50 if ca else None,
                                color_match_alpha_ab=0.12 if ca else None,
                                desaturate_ambient=0.55 if ca else 0.0,
                            ),
                            prompt,
                            seed_salt=(k + 37) * 19,
                            tag=f"{sid}/{bid} stage_{k} (zoom_out)",
                        )
                        b_imgs[k] = cand
                        b_scores[k] = round(best_sc, 2)
                        b_changed = True

                b_final = [img for img in b_imgs if img is not None]
                assert len(b_final) == n_b, f"Branch {bid} left unresolved stages"
                if enable_color_transfer and not sb.get("skip_palette_anchor") and not br.get("skip_palette_anchor"):
                    b_core_stages = {idx for c_i in b_a_list for idx in (c_i - 1, c_i)}
                    for k in range(n_b):
                        if k in b_core_stages or b_stages[k].get("skip_palette_anchor"):
                            continue
                        prev_col = b_trans[k]["type"] in COLOR_ANAGRAM_OPS
                        next_col = k + 1 < n_b and b_trans[k + 1]["type"] in COLOR_ANAGRAM_OPS
                        if prev_col or next_col:
                            continue
                        b_final[k] = soft_palette_anchor(b_final[k], final_imgs[0], alpha_l=0.08, alpha_ab=0.18)

                for b_idx in b_a_list:
                    op_used = b_trans[b_idx]["type"]
                    p_mae, p_max = verify_core_transition_parity(b_final[b_idx - 1], b_final[b_idx], op_used)
                    print(
                        f"[Compiler Branch Parity OK] {sid}/{bid} core_{b_idx} ({op_used}): "
                        f"MAE={p_mae:.3f}/255 Max={p_max:.1f}/255",
                        flush=True,
                    )

                for k, img in enumerate(b_final):
                    img.save(story_out / f"branch_{bid}_stage_{k}.png")
                _build_contact_sheet(
                    b_stages,
                    b_trans[1:] + [{"type": "end"}],
                    b_final,
                    b_scores,
                    story_out / f"contact_sheet_branch_{bid}.png",
                )

                seg_start = len(segments)
                for k, tr in enumerate(b_trans):
                    s_from = sb["stages"][fork_stage] if k == 0 else b_stages[k - 1]
                    s_to = b_stages[k]
                    src_rel = trunk_ref_rel if k == 0 else f"stories/{sid}/branch_{bid}_stage_{k - 1}.png"
                    dst_rel = f"stories/{sid}/branch_{bid}_stage_{k}.png"
                    seg = _build_webgl_segment(
                        tr, seg_start + k, s_from, s_to, sid, src_tex=src_rel, dst_tex=dst_rel
                    )
                    if k in b_a_list:
                        m = best_if_by_task[f"{sid}__branch_{bid}__core_{k}"]["metrics"]
                        seg["confusion_matrix"] = m["matrix"]
                        seg["concealment"] = round(m["concealment"], 4)
                        seg["margin"] = round(m["margin"], 2)
                        seg["realism_penalty"] = round(m["realism_penalty"], 3)
                        seg["max_neon_ratio"] = round(m["max_neon_ratio"], 4)
                        seg["min_anchor_gap"] = round(m["min_anchor_gap"], 2)
                    segments.append(seg)
                branch_seg_ranges[bid] = (seg_start, n_b)
                branch_summaries[bid] = {
                    "fork_stage": fork_stage,
                    "stage_scores": b_scores,
                    "stage_realism": scorer.score_realism(b_final),
                }

            manifest: Dict[str, Any] = {
                "id": f"story_{sid}",
                "title": sb["title"],
                "story_input": sb["story_input"],
                "segments": segments,
            }
            if sb.get("theme"):
                manifest["theme"] = sb["theme"]
            if sb.get("branches"):
                manifest["interaction_mode"] = sb.get("interaction_mode", "freeform")
                dag_nodes: Dict[str, Any] = {}
                n_trunk_segs = len(sb["transitions"])
                choices_by_node: Dict[str, List[Dict[str, Any]]] = {}
                for br in sb["branches"]:
                    bid = br["id"]
                    fork_stage = int(br["fork_stage"])
                    fork_nid = f"n{max(0, fork_stage - 1)}"
                    ch: Dict[str, Any] = {
                        "label": br["choice_label"],
                        "next": f"b_{bid}_0",
                    }
                    if br.get("region"):
                        ch["region"] = br["region"]
                    if br.get("requires_clue"):
                        ch["requires_clue"] = br["requires_clue"]
                    if br.get("locked_hint"):
                        ch["locked_hint"] = br["locked_hint"]
                    choices_by_node.setdefault(fork_nid, []).append(ch)

                for i in range(n_trunk_segs):
                    nid = f"n{i}"
                    st_to = sb["stages"][i + 1]
                    node_obj: Dict[str, Any] = {
                        "segment": i,
                        "title": st_to["label"],
                        "subtitle": st_to["subtitle"],
                    }
                    if st_to.get("grants_clue"):
                        node_obj["grants_clue"] = st_to["grants_clue"]
                    if nid in choices_by_node:
                        node_obj["prompt_title"] = sb.get("fork_prompt_title") or st_to["label"]
                        node_obj["prompt_desc"] = sb.get("fork_prompt_desc") or st_to["subtitle"]
                        node_obj["choices"] = choices_by_node[nid]
                    elif i + 1 < n_trunk_segs:
                        node_obj["next"] = f"n{i + 1}"
                    else:
                        node_obj["ending"] = True
                        node_obj["ending_title"] = st_to["label"]
                        node_obj["ending_summary"] = st_to["subtitle"]
                    dag_nodes[nid] = node_obj

                for br in sb["branches"]:
                    bid = br["id"]
                    seg_start, n_b = branch_seg_ranges[bid]
                    for k, b_st in enumerate(br["stages"]):
                        bnid = f"b_{bid}_{k}"
                        bnode: Dict[str, Any] = {
                            "segment": seg_start + k,
                            "title": b_st["label"],
                            "subtitle": b_st["subtitle"],
                        }
                        if b_st.get("grants_clue"):
                            bnode["grants_clue"] = b_st["grants_clue"]
                        fb = b_st.get("flashback") or (br.get("flashback") if k == n_b - 1 else None)
                        if isinstance(fb, dict) and fb.get("image"):
                            fb_copy = dict(fb)
                            if not str(fb_copy["image"]).startswith("stories/"):
                                fb_copy["image"] = f"stories/{sid}/{fb_copy['image']}"
                            bnode["flashback"] = fb_copy
                        if k + 1 < n_b:
                            bnode["next"] = f"b_{bid}_{k + 1}"
                        else:
                            bnode["ending"] = True
                            bnode["ending_title"] = br.get("ending_title") or b_st["label"]
                            bnode["ending_summary"] = br.get("ending_summary") or b_st["subtitle"]
                            if br.get("grants_clue"):
                                bnode["grants_clue"] = br["grants_clue"]
                        dag_nodes[bnid] = bnode

                manifest["dag"] = {"start": "n0", "nodes": dag_nodes}

            (story_out / "storyboard.json").write_text(json.dumps(sb, indent=2, ensure_ascii=False), encoding="utf-8")
            (story_out / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

            summary: Dict[str, Any] = {
                "id": sid,
                "title": sb["title"],
                "core_seeds": core_seeds,
                "core_parity_mae": core_parity_mae,
                "stage_scores": stage_scores,
                "stage_realism": stage_realism,
            }
            if branch_summaries:
                summary["branches"] = branch_summaries
            (story_out / "metrics.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
            summaries.append(summary)

        zoomer.unload()

        # Phase D: Depth Anything V2 Monocular Depth Maps (always runs)
        if enable_depth and self.depth_dir.exists():
            from .depth import DepthEstimator, inject_depth_into_manifest

            depth_est = DepthEstimator(model_dir=str(self.depth_dir), device=self.device)
            try:
                for sb in storyboards:
                    created = inject_depth_into_manifest(stories_dir / sb["id"] / "manifest.json", outputs_root, depth_est)
                    print(f"[Depth] {sb['id']}: generated {len(created)} depth maps", flush=True)
            finally:
                depth_est.unload()

        return summaries
