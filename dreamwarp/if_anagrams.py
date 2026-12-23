"""Pixel-Space DeepFloyd IF Stage I (64x64) + Stage II (256x256) Multi-View Visual Anagrams."""

from __future__ import annotations

import gc
import math
from pathlib import Path
from typing import Any, Callable, Dict, List, Sequence, Tuple

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

# Fixed deterministic 4x4 derangement + per-tile 90-deg CW rotations (exact divisor of 64, 256, 512, 1024)
JIGSAW_PERM_4X4: List[int] = [5, 14, 7, 12, 15, 2, 9, 0, 11, 4, 13, 6, 3, 8, 1, 10]
JIGSAW_ROTS_4X4: List[int] = [1, 2, 3, 1, 2, 1, 3, 2, 1, 3, 2, 1, 3, 2, 1, 3]
QUAD_PERM_2X2: List[int] = [3, 2, 1, 0]
QUAD_ROTS_2X2: List[int] = [0, 0, 0, 0]
INNER_CIRCLE_R: float = 0.42
RING_R1: float = 0.27
RING_R2: float = 0.46
HYBRID_SIGMA_64: float = 2.0
HYBRID_VIEW_SIGMA_256: float = 6.5

ASPECT_PRESETS: Dict[str, Tuple[Tuple[int, int], Tuple[int, int], Tuple[int, int]]] = {
    "1:1": ((64, 64), (256, 256), (1024, 1024)),
    "16:9": ((80, 48), (320, 192), (1280, 768)),
    "4:3": ((64, 48), (256, 192), (1024, 768)),
    "3:4": ((48, 64), (192, 256), (768, 1024)),
    "9:16": ((48, 80), (192, 320), (768, 1280)),
}
NON_SQUARE_SAFE_OPS = {
    "rotate180",
    "flip_v",
    "luma_invert",
    "color_invert",
    "rgb_cycle",
    "quad_swap",
    "roll_x_half",
    "hybrid",
    "inner_circle",
}


def resolve_aspect_dims(aspect_ratio: str = "1:1") -> Tuple[Tuple[int, int], Tuple[int, int], Tuple[int, int]]:
    """Return ((w1, h1), (w2, h2), (w3, h3)) for Stage I, Stage II, and SDXL 4x output."""
    key = (aspect_ratio or "1:1").strip()
    return ASPECT_PRESETS.get(key, ASPECT_PRESETS["1:1"])
DEFAULT_NEGATIVE_PROMPT: str = (
    "cropped head, headless, severed limbs, disembodied torso, missing arms, deformed hands, "
    "extra limbs, distorted creepy face, uncanny valley, mutilated anatomy, cut off body at border"
)


def tensor_to_pil(t: torch.Tensor) -> Image.Image:
    arr = ((t[0].float().clamp(-1.0, 1.0) + 1.0) * 127.5).permute(1, 2, 0).detach().cpu().numpy().astype(np.uint8)
    return Image.fromarray(arr)


def _jigsaw_fwd(x: torch.Tensor) -> torch.Tensor:
    b, c, h, w = x.shape
    th, tw = h // 4, w // 4
    src_tiles = [x[:, :, (i // 4) * th : (i // 4 + 1) * th, (i % 4) * tw : (i % 4 + 1) * tw] for i in range(16)]
    out = torch.empty_like(x)
    for dst in range(16):
        r, col = dst // 4, dst % 4
        tile = torch.rot90(src_tiles[JIGSAW_PERM_4X4[dst]], k=-JIGSAW_ROTS_4X4[dst], dims=(-2, -1))
        out[:, :, r * th : (r + 1) * th, col * tw : (col + 1) * tw] = tile
    return out


def _jigsaw_inv(y: torch.Tensor) -> torch.Tensor:
    b, c, h, w = y.shape
    th, tw = h // 4, w // 4
    dst_tiles = [y[:, :, (i // 4) * th : (i // 4 + 1) * th, (i % 4) * tw : (i % 4 + 1) * tw] for i in range(16)]
    out = torch.empty_like(y)
    for dst in range(16):
        src = JIGSAW_PERM_4X4[dst]
        sr, sc = src // 4, src % 4
        tile = torch.rot90(dst_tiles[dst], k=JIGSAW_ROTS_4X4[dst], dims=(-2, -1))
        out[:, :, sr * th : (sr + 1) * th, sc * tw : (sc + 1) * tw] = tile
    return out


def _radial_r2(h: int, w: int, device: torch.device) -> torch.Tensor:
    cy = (h - 1) / 2.0
    cx = (w - 1) / 2.0
    yy, xx = torch.meshgrid(
        torch.arange(h, device=device, dtype=torch.float32),
        torch.arange(w, device=device, dtype=torch.float32),
        indexing="ij",
    )
    return ((yy - cy) / h) ** 2 + ((xx - cx) / w) ** 2


def _inner_circle_fwd(x: torch.Tensor) -> torch.Tensor:
    """Exact bijective 180-deg inner-circle dial rotation (outer frame stays static)."""
    _, _, h, w = x.shape
    mask = (_radial_r2(h, w, x.device) <= (INNER_CIRCLE_R ** 2)).unsqueeze(0).unsqueeze(0)
    rot = torch.rot90(x, k=2, dims=(-2, -1))
    return torch.where(mask, rot, x)


def _inner_circle_inv(y: torch.Tensor) -> torch.Tensor:
    return _inner_circle_fwd(y)


def _concentric_rings_fwd(x: torch.Tensor) -> torch.Tensor:
    """Exact bijective 3-zone concentric lock: inner 180, middle +90 CW, outer static."""
    _, _, h, w = x.shape
    r2 = _radial_r2(h, w, x.device)
    m_in = (r2 <= (RING_R1 ** 2)).unsqueeze(0).unsqueeze(0)
    m_mid = ((r2 > (RING_R1 ** 2)) & (r2 <= (RING_R2 ** 2))).unsqueeze(0).unsqueeze(0)
    in_rot = torch.rot90(x, k=2, dims=(-2, -1))
    mid_rot = torch.rot90(x, k=-1, dims=(-2, -1))
    out = torch.where(m_mid, mid_rot, x)
    return torch.where(m_in, in_rot, out)


def _concentric_rings_inv(y: torch.Tensor) -> torch.Tensor:
    _, _, h, w = y.shape
    r2 = _radial_r2(h, w, y.device)
    m_in = (r2 <= (RING_R1 ** 2)).unsqueeze(0).unsqueeze(0)
    m_mid = ((r2 > (RING_R1 ** 2)) & (r2 <= (RING_R2 ** 2))).unsqueeze(0).unsqueeze(0)
    in_rot = torch.rot90(y, k=2, dims=(-2, -1))
    mid_rot = torch.rot90(y, k=1, dims=(-2, -1))
    out = torch.where(m_mid, mid_rot, y)
    return torch.where(m_in, in_rot, out)


def gaussian_lowpass(x: torch.Tensor, sigma: float) -> torch.Tensor:
    """Separable reflect-padded 2D Gaussian low-pass filter (preserves constants)."""
    if sigma <= 0.0:
        return x
    orig_dtype = x.dtype
    xf = x.float()
    b, c, h, w = xf.shape
    rad = max(2, int(round(3.0 * sigma)))
    coords = torch.arange(-rad, rad + 1, device=xf.device, dtype=torch.float32)
    k1d = torch.exp(-0.5 * (coords / float(sigma)) ** 2)
    k1d = k1d / k1d.sum()

    kw = k1d.view(1, 1, 1, -1).repeat(c, 1, 1, 1)
    kh = k1d.view(1, 1, -1, 1).repeat(c, 1, 1, 1)

    pad_mode = "reflect" if (h > rad and w > rad) else "replicate"
    padded = F.pad(xf, (rad, rad, rad, rad), mode=pad_mode)
    tmp = F.conv2d(padded, kw, groups=c)
    out = F.conv2d(tmp, kh, groups=c)
    return out.to(orig_dtype)


def _luma_invert(x: torch.Tensor) -> torch.Tensor:
    """Orthogonal Householder reflection across the luminance axis (flips brightness, preserves hue)."""
    return x - 2.0 * x.mean(dim=1, keepdim=True)


def _get_pixel_transforms(
    transform: str,
) -> Tuple[Callable[[torch.Tensor], torch.Tensor], Callable[[torch.Tensor], torch.Tensor], float]:
    if transform == "identity":
        return (lambda x: x, lambda x: x, 0.0)
    if transform == "rotate180":
        return (
            lambda x: torch.rot90(x, k=2, dims=(-2, -1)),
            lambda x: torch.rot90(x, k=2, dims=(-2, -1)),
            math.pi,
        )
    if transform == "rotate90":
        return (
            lambda x: torch.rot90(x, k=-1, dims=(-2, -1)),
            lambda x: torch.rot90(x, k=1, dims=(-2, -1)),
            math.pi / 2.0,
        )
    if transform == "flip_v":
        return (
            lambda x: torch.flip(x, dims=[-2]),
            lambda x: torch.flip(x, dims=[-2]),
            1.0,
        )
    if transform == "color_invert":
        return (
            lambda x: -x,
            lambda x: -x,
            1.0,
        )
    if transform == "luma_invert":
        return _luma_invert, _luma_invert, 1.0
    if transform == "rot180_luma":
        return (
            lambda x: _luma_invert(torch.rot90(x, k=2, dims=(-2, -1))),
            lambda y: torch.rot90(_luma_invert(y), k=2, dims=(-2, -1)),
            math.pi,
        )
    if transform == "jigsaw":
        return _jigsaw_fwd, _jigsaw_inv, 1.0
    if transform == "quad_swap":
        return (
            lambda x: torch.roll(x, shifts=(x.shape[-2] // 2, x.shape[-1] // 2), dims=(-2, -1)),
            lambda x: torch.roll(x, shifts=(x.shape[-2] // 2, x.shape[-1] // 2), dims=(-2, -1)),
            1.0,
        )
    if transform == "roll_x_half":
        return (
            lambda x: torch.roll(x, shifts=x.shape[-1] // 2, dims=-1),
            lambda x: torch.roll(x, shifts=x.shape[-1] // 2, dims=-1),
            1.0,
        )
    if transform == "rgb_cycle":
        return (
            lambda x: x[:, [1, 2, 0], :, :].contiguous(),
            lambda y: y[:, [2, 0, 1], :, :].contiguous(),
            1.0,
        )
    if transform == "transpose":
        return (
            lambda x: x.transpose(-2, -1).contiguous(),
            lambda x: x.transpose(-2, -1).contiguous(),
            1.0,
        )
    if transform == "inner_circle":
        return _inner_circle_fwd, _inner_circle_inv, math.pi
    if transform == "concentric_rings":
        return _concentric_rings_fwd, _concentric_rings_inv, 1.0
    if transform == "hybrid":
        return (
            lambda x: gaussian_lowpass(x, HYBRID_VIEW_SIGMA_256 * (x.shape[-1] / 256.0)),
            lambda x: x,
            HYBRID_VIEW_SIGMA_256,
        )
    raise ValueError(f"Unsupported pixel transform: {transform}")


def apply_pixel_transform(x: torch.Tensor, transform: str, inverse: bool = False) -> torch.Tensor:
    fwd, inv, _ = _get_pixel_transforms(transform)
    return inv(x) if inverse else fwd(x)


def _balance_guidance_deltas(
    deltas: List[torch.Tensor],
    min_scale: float = 0.70,
    max_scale: float = 1.40,
) -> List[torch.Tensor]:
    """Equalize per-sample L2 norm across per-view CFG guidance deltas (supports B >= 1)."""
    if len(deltas) < 2:
        return deltas
    norms = [d.float().flatten(1).norm(dim=1).view(-1, 1, 1, 1) + 1e-6 for d in deltas]
    mean_n = sum(norms) / len(norms)
    balanced: List[torch.Tensor] = []
    for d, n_k in zip(deltas, norms):
        scale = (mean_n / n_k).clamp(min=min_scale, max=max_scale).to(d.dtype)
        balanced.append(d * scale)
    return balanced


@torch.no_grad()
def encode_prompts_cpu(
    prompts: Sequence[str],
    t5_dir: str | Path,
    negative_prompt: str = DEFAULT_NEGATIVE_PROMPT,
) -> Dict[str, torch.Tensor]:
    """Encode all unique prompts + '' using T5-XXL bf16 (on GPU when VRAM allows, else 4-thread CPU), then free T5."""
    from transformers import T5EncoderModel, T5Tokenizer

    torch.set_num_threads(4)
    t5_path = str(Path(t5_dir).expanduser())
    print(f"[IF-T5] Loading T5Tokenizer + T5EncoderModel from {t5_path}...", flush=True)
    tokenizer = T5Tokenizer.from_pretrained(t5_path, local_files_only=True)
    text_encoder = T5EncoderModel.from_pretrained(
        t5_path,
        torch_dtype=torch.bfloat16,
        low_cpu_mem_usage=True,
        local_files_only=True,
    )
    text_encoder.eval()
    print("[IF-T5] Loaded weights, moving to GPU if available...", flush=True)

    enc_dev = torch.device("cpu")
    if torch.cuda.is_available():
        try:
            text_encoder = text_encoder.to("cuda")
            enc_dev = torch.device("cuda")
            print("[IF-T5] T5-XXL moved to GPU for fast encoding.", flush=True)
        except torch.cuda.OutOfMemoryError:
            torch.cuda.empty_cache()
            text_encoder = text_encoder.to("cpu")
            print("[IF-T5] GPU OOM for T5-XXL; falling back to 4-thread CPU.", flush=True)

    base_prompts = [""]
    if negative_prompt:
        base_prompts.append(negative_prompt)
    unique_prompts = list(dict.fromkeys(base_prompts + list(prompts)))
    embeds: Dict[str, torch.Tensor] = {}
    for p in unique_prompts:
        cleaned = p.lower().strip()
        text_inputs = tokenizer(
            cleaned,
            padding="max_length",
            max_length=77,
            truncation=True,
            add_special_tokens=True,
            return_tensors="pt",
        )
        out = text_encoder(
            text_inputs.input_ids.to(enc_dev),
            attention_mask=text_inputs.attention_mask.to(enc_dev),
        )[0]
        assert torch.isfinite(out).all(), f"Non-finite T5 output for prompt: {p}"
        embeds[p] = out.to(torch.float16).cpu()

    del tokenizer, text_encoder
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    gc.collect()
    print(f"[IF-T5] Encoded {len(embeds)} prompts on {enc_dev} and freed T5.", flush=True)
    return embeds


@torch.no_grad()
def run_stage1_pixel_anagrams(
    tasks: Sequence[Dict[str, Any]],
    prompt_embeds: Dict[str, torch.Tensor],
    if_i_dir: str | Path,
    device: str = "cuda",
    num_steps: int = 50,
    guidance_scale: float = 10.0,
    norm_balance: bool = True,
    time_schedule: bool = True,
    seed_batch_size: int | None = None,
    negative_prompt: str = DEFAULT_NEGATIVE_PROMPT,
) -> List[Dict[str, Any]]:
    """Run DeepFloyd IF Stage I (64x64) K-view (K >= 2) pixel-space reverse diffusion with batched SDPA."""
    from diffusers import DDPMScheduler, UNet2DConditionModel

    if_i_path = str(Path(if_i_dir).expanduser())
    dev = torch.device(device)
    if seed_batch_size is None:
        if dev.type == "cuda":
            vram_gb = torch.cuda.get_device_properties(dev).total_memory / (1024 ** 3)
            bs_limit = 4 if vram_gb >= 16.0 else (2 if vram_gb >= 10.0 else 1)
        else:
            bs_limit = 1
    else:
        bs_limit = max(1, int(seed_batch_size))

    print(f"[IF-I] Loading Stage I UNet (64x64) onto {dev} (SDPA batched, seed_batch_size={bs_limit})...", flush=True)
    unet = UNet2DConditionModel.from_pretrained(
        if_i_path,
        subfolder="unet",
        torch_dtype=torch.float16,
        variant="fp16",
        local_files_only=True,
    ).to(dev)
    unet.eval()

    scheduler = DDPMScheduler.from_pretrained(if_i_path, subfolder="scheduler", local_files_only=True)
    uncond_key = negative_prompt if (negative_prompt and negative_prompt in prompt_embeds) else ""
    uncond_emb = prompt_embeds[uncond_key].to(dev)

    results: List[Dict[str, Any]] = []
    sliced_fallback = False

    def _run_chunk(
        chunk_seeds: Sequence[int],
        txs: Sequence[Tuple[Callable[[torch.Tensor], torch.Tensor], Callable[[torch.Tensor], torch.Tensor], float]],
        embs: Sequence[torch.Tensor],
        is_hybrid: bool,
        num_views: int,
        w_view: float,
        stage1_wh: Tuple[int, int],
    ) -> torch.Tensor:
        w1, h1 = stage1_wh
        b_sz = len(chunk_seeds)
        scheduler.set_timesteps(num_steps, device=dev)
        gens = [torch.Generator(device=dev).manual_seed(int(sd)) for sd in chunk_seeds]
        x_t = torch.cat(
            [torch.randn((1, 3, h1, w1), generator=g, device=dev, dtype=torch.float16) for g in gens],
            dim=0,
        )

        uncond_b = uncond_emb.expand(b_sz, -1, -1)
        embs_b = [e.expand(b_sz, -1, -1) for e in embs]
        if is_hybrid:
            emb_in = torch.cat([uncond_b, embs_b[0], embs_b[1]], dim=0)
        else:
            emb_in = torch.cat([e for eb in embs_b for e in (uncond_b, eb)], dim=0)

        for step_idx, t in enumerate(scheduler.timesteps):
            if time_schedule:
                frac = step_idx / max(len(scheduler.timesteps) - 1, 1)
                cfg_t = guidance_scale * (0.90 + 0.25 * math.cos(0.5 * math.pi * frac))
            else:
                cfg_t = guidance_scale

            if is_hybrid:
                x_in = torch.cat([x_t, x_t, x_t], dim=0)
                out_u, out_c0, out_c1 = unet(x_in, t, encoder_hidden_states=emb_in).sample.chunk(3, dim=0)
                eps_u, _ = out_u.split(3, dim=1)
                eps_c0, var_c0 = out_c0.split(3, dim=1)
                eps_c1, var_c1 = out_c1.split(3, dim=1)
                deltas = [eps_c0 - eps_u, eps_c1 - eps_u]
                if norm_balance:
                    deltas = _balance_guidance_deltas(deltas)
                eps_high = eps_u + cfg_t * deltas[0]
                eps_low = eps_u + cfg_t * deltas[1]
                sigma = HYBRID_SIGMA_64 * (min(x_t.shape[-2], x_t.shape[-1]) / 64.0)
                eps_sum = gaussian_lowpass(eps_low, sigma) + (eps_high - gaussian_lowpass(eps_high, sigma))
                var_sum = 0.5 * (var_c0 + var_c1)
            else:
                x_views = [fwd_k(x_t) for fwd_k, _, _ in txs]
                x_in = torch.cat([xv for xv in x_views for _ in range(2)], dim=0)
                chunks = unet(x_in, t, encoder_hidden_states=emb_in).sample.chunk(2 * num_views, dim=0)
                eps_u_list: List[torch.Tensor] = []
                delta_list: List[torch.Tensor] = []
                var_list: List[torch.Tensor] = []
                for k in range(num_views):
                    eps_u, _ = chunks[2 * k].split(3, dim=1)
                    eps_c, var_c = chunks[2 * k + 1].split(3, dim=1)
                    eps_u_list.append(eps_u)
                    delta_list.append(eps_c - eps_u)
                    var_list.append(var_c)
                if norm_balance:
                    delta_list = _balance_guidance_deltas(delta_list)

                eps_sum = torch.zeros_like(x_t)
                var_sum = torch.zeros_like(x_t)
                for (_, inv_k, _), eps_u, d_k, var_c in zip(txs, eps_u_list, delta_list, var_list):
                    eps_k = eps_u + cfg_t * d_k
                    eps_sum = eps_sum + w_view * inv_k(eps_k)
                    var_sum = var_sum + w_view * inv_k(var_c)

            model_out = torch.cat([eps_sum, var_sum], dim=1)
            x_t = scheduler.step(model_out, t, x_t, generator=gens).prev_sample
        return x_t

    for task in tasks:
        t_names = list(task["transforms"]) if "transforms" in task else ["identity", task["transform"]]
        is_hybrid = "hybrid" in t_names
        num_views = len(t_names)
        assert len(task["prompts"]) == num_views
        txs = [_get_pixel_transforms(tn) for tn in t_names]
        embs = [prompt_embeds[p].to(dev) for p in task["prompts"]]
        w_view = 1.0 / num_views
        seeds = list(task["seeds"])
        s1_wh = tuple(task.get("stage1_size", (64, 64)))
        s2_wh = tuple(task.get("stage2_size", (s1_wh[0] * 4, s1_wh[1] * 4)))

        cur_bs = bs_limit
        s_idx = 0
        while s_idx < len(seeds):
            chunk_seeds = seeds[s_idx : s_idx + cur_bs]
            try:
                x_chunk = _run_chunk(chunk_seeds, txs, embs, is_hybrid, num_views, w_view, (int(s1_wh[0]), int(s1_wh[1])))
            except torch.cuda.OutOfMemoryError:
                torch.cuda.empty_cache()
                if cur_bs > 1:
                    cur_bs = max(1, cur_bs // 2)
                    print(f"[IF-I] CUDA OOM; reducing seed_batch_size -> {cur_bs}", flush=True)
                    continue
                if not sliced_fallback:
                    unet.set_attention_slice("auto")
                    sliced_fallback = True
                    print("[IF-I] CUDA OOM at B=1; enabled attention_slice fallback", flush=True)
                    continue
                raise

            for b_idx, seed in enumerate(chunk_seeds):
                results.append(
                    {
                        "task_name": task["name"],
                        "prompts": list(task["prompts"]),
                        "transforms": t_names,
                        "transform": t_names[1],
                        "angle": txs[1][2],
                        "seed": int(seed),
                        "stage1_size": (int(s1_wh[0]), int(s1_wh[1])),
                        "stage2_size": (int(s2_wh[0]), int(s2_wh[1])),
                        "img_64": x_chunk[b_idx : b_idx + 1].clamp(-1.0, 1.0).cpu(),
                    }
                )
                print(
                    f"[IF-I] Generated {s1_wh[0]}x{s1_wh[1]} candidate ({num_views} views, B={len(chunk_seeds)}): {task['name']} seed={seed}",
                    flush=True,
                )
            s_idx += len(chunk_seeds)

    del unet, scheduler, uncond_emb
    torch.cuda.empty_cache()
    gc.collect()
    return results


@torch.no_grad()
def run_stage2_multiview_sr(
    candidates_64: Sequence[Dict[str, Any]],
    prompt_embeds: Dict[str, torch.Tensor],
    if_ii_dir: str | Path,
    device: str = "cuda",
    num_steps: int = 50,
    guidance_scale: float = 4.0,
    noise_level: int = 250,
    norm_balance: bool = True,
    negative_prompt: str = DEFAULT_NEGATIVE_PROMPT,
) -> List[Dict[str, Any]]:
    """Run DeepFloyd IF Stage II (256x256) K-view super-resolution with batched CFG+views SDPA."""
    from diffusers import DDPMScheduler, UNet2DConditionModel

    if_ii_path = str(Path(if_ii_dir).expanduser())
    dev = torch.device(device)
    print("[IF-II] Loading Stage II UNet (256x256) onto GPU (SDPA batched)...", flush=True)
    unet = UNet2DConditionModel.from_pretrained(
        if_ii_path,
        subfolder="unet",
        torch_dtype=torch.float16,
        variant="fp16",
        local_files_only=True,
    ).to(dev)
    unet.eval()

    scheduler = DDPMScheduler.from_pretrained(if_ii_path, subfolder="scheduler", local_files_only=True)
    img_noising_scheduler = DDPMScheduler.from_pretrained(
        if_ii_path, subfolder="image_noising_scheduler", local_files_only=True
    )
    uncond_key = negative_prompt if (negative_prompt and negative_prompt in prompt_embeds) else ""
    uncond_emb = prompt_embeds[uncond_key].to(dev)
    noise_lvl_t = torch.tensor([noise_level], device=dev, dtype=torch.long)

    enriched: List[Dict[str, Any]] = []

    for item in candidates_64:
        t_names = list(item.get("transforms", ["identity", item["transform"]]))
        is_hybrid = "hybrid" in t_names
        num_views = len(t_names)
        txs = [_get_pixel_transforms(tn) for tn in t_names]
        embs = [prompt_embeds[p].to(dev) for p in item["prompts"]]
        w_view = 1.0 / num_views

        gen = torch.Generator(device=dev).manual_seed(int(item["seed"]) + 1000)
        img_64 = item["img_64"].to(dev)
        w2, h2 = item.get("stage2_size", (256, 256))
        w2, h2 = int(w2), int(h2)
        upscaled = F.interpolate(img_64.float(), size=(h2, w2), mode="bilinear", align_corners=False).to(torch.float16)

        noise_cond = torch.randn(upscaled.shape, generator=gen, device=dev, dtype=torch.float16)
        noisy_up = img_noising_scheduler.add_noise(upscaled, noise_cond, noise_lvl_t)

        scheduler.set_timesteps(num_steps, device=dev)
        x_t = torch.randn((1, 3, h2, w2), generator=gen, device=dev, dtype=torch.float16)

        if is_hybrid:
            emb_in = torch.cat([uncond_emb, embs[0], embs[1]], dim=0)
            noise_lvl_in = noise_lvl_t.expand(3)
        else:
            emb_in = torch.cat([e for emb_k in embs for e in (uncond_emb, emb_k)], dim=0)
            noise_lvl_in = noise_lvl_t.expand(2 * num_views)

        for t in scheduler.timesteps:
            if is_hybrid:
                in_k = torch.cat([x_t, noisy_up], dim=1)
                in_batch = in_k.expand(3, -1, -1, -1)
                out_u, out_c0, out_c1 = unet(
                    in_batch, t, encoder_hidden_states=emb_in, class_labels=noise_lvl_in
                ).sample.chunk(3, dim=0)
                eps_u, _ = out_u.split(3, dim=1)
                eps_c0, var_c0 = out_c0.split(3, dim=1)
                eps_c1, var_c1 = out_c1.split(3, dim=1)
                deltas = [eps_c0 - eps_u, eps_c1 - eps_u]
                if norm_balance:
                    deltas = _balance_guidance_deltas(deltas)
                eps_high = eps_u + guidance_scale * deltas[0]
                eps_low = eps_u + guidance_scale * deltas[1]
                sigma = HYBRID_SIGMA_64 * (min(x_t.shape[-2], x_t.shape[-1]) / 64.0)
                eps_sum = gaussian_lowpass(eps_low, sigma) + (eps_high - gaussian_lowpass(eps_high, sigma))
                var_sum = 0.5 * (var_c0 + var_c1)
            else:
                in_views = [torch.cat([fwd_k(x_t), fwd_k(noisy_up)], dim=1) for fwd_k, _, _ in txs]
                in_batch = torch.cat([iv for iv in in_views for _ in range(2)], dim=0)
                chunks = unet(
                    in_batch, t, encoder_hidden_states=emb_in, class_labels=noise_lvl_in
                ).sample.chunk(2 * num_views, dim=0)
                eps_u_list = []
                delta_list = []
                var_list = []
                for k in range(num_views):
                    eps_u, _ = chunks[2 * k].split(3, dim=1)
                    eps_c, var_c = chunks[2 * k + 1].split(3, dim=1)
                    eps_u_list.append(eps_u)
                    delta_list.append(eps_c - eps_u)
                    var_list.append(var_c)
                if norm_balance:
                    delta_list = _balance_guidance_deltas(delta_list)

                eps_sum = torch.zeros_like(x_t)
                var_sum = torch.zeros_like(x_t)
                for (_, inv_k, _), eps_u, d_k, var_c in zip(txs, eps_u_list, delta_list, var_list):
                    eps_k = eps_u + guidance_scale * d_k
                    eps_sum = eps_sum + w_view * inv_k(eps_k)
                    var_sum = var_sum + w_view * inv_k(var_c)

            model_out = torch.cat([eps_sum, var_sum], dim=1)
            x_t = scheduler.step(model_out, t, x_t, generator=gen).prev_sample

        canon_256 = x_t.clamp(-1.0, 1.0).float().cpu()
        if is_hybrid:
            view_tensors = [canon_256, gaussian_lowpass(canon_256, HYBRID_VIEW_SIGMA_256)]
        else:
            view_tensors = [fwd_k(canon_256) for fwd_k, _, _ in txs]
        view_pils = [tensor_to_pil(vt) for vt in view_tensors]

        out_entry = dict(item)
        out_entry["canonical_tensor"] = canon_256
        out_entry["view_tensors"] = view_tensors
        out_entry["view_pils"] = view_pils
        out_entry["view1_tensor"] = view_tensors[1]
        out_entry["canonical_pil"] = view_pils[0]
        out_entry["view1_pil"] = view_pils[1]
        enriched.append(out_entry)
        print(f"[IF-II] Upscaled {w2}x{h2} candidate ({num_views} views): {item['task_name']} seed={item['seed']}", flush=True)

    del unet, scheduler, img_noising_scheduler, uncond_emb
    torch.cuda.empty_cache()
    gc.collect()
    return enriched
