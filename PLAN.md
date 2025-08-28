# AI Video Trailer Maker — Delivery Plan (v0.1)
_Date: 2025-08-28 • Owner: PM/Tech Lead • Status: Draft_

## 0) One-liner
**“Turn long films or streams into punchy, captioned, beat-synced trailers—automatically scored, branded, and export-ready for every platform.”**

## 1) Goals & Non-Goals (V1)
**Goals**
- End-to-end pipeline from ingest → analysis (shots/beats/ASR/vision) → highlight scoring → edit-plan → captions/graphics → render → QC → export.
- Beat-synced edits aligned to musical downbeats with smart transitions and audio ducking.
- Multilingual captions (SRT/VTT + burn-in) with kinetic styles and safe-zone compliance.
- Smart reframing (9:16/1:1/4:5/16:9) with subject tracking and platform presets.
- Brand kits (fonts/colors/positions), intro/outro/CTA overlays, and license manifests for music/SFX.
- Exports: H.264/H.265/AV1 MP4, ProRes MOV, GIF snippets; EDL/XML for NLEs; JSON timeline bundle.

**Non-Goals**
- Automatic public posting to social networks (out of scope for V1).
- Music scraping or unlicensed usage; only licensed or user-provided libraries.
- Full non-linear editor parity; this is a focused trailer-generation tool with light edits.

## 2) Scope
**In-scope**
- Uploads & proxies; S3/Drive ingest; ffprobe/metadata.
- Shot/scene detection, ASR + diarization, beat/onset tracking, face/logo/saliency detection.
- Highlight scoring & narrative plan (hook→build→payoff→CTA); beat-snapped cuts.
- Captions (style presets), smart reframing, brand graphics and CTAs.
- Rendering (GPU NVENC/VAAPI), QC (LUFS/black frames/caption overlap), exports (EDL/XML/JSON).
- Multi-duration & multi-aspect variants; batch export.
- Audit logs; per-tenant RLS; license manifests.

**Out-of-scope**
- Live switching/stream production; real-time broadcast playout.
- 3D motion graphics editor (use templates only in V1).

## 3) Workstreams & Success Criteria
1. **Ingest & Analysis** — ✅ Robust, fast analysis tracks (shots/beats/ASR/vision) reusable across variants.
2. **Music & Edit Planning** — ✅ Beat grid + auto music pick; edit plan meets duration with beat-snapped cuts.
3. **Captions, Reframing & Brand Graphics** — ✅ Safe-zone compliant kinetic captions; subject-tracked reframing; brand kits.
4. **Render, QC & Export** — ✅ GPU-accelerated renders; QC metrics attached; platform-ready exports, EDL/XML + JSON bundles.
5. **SRE, Security & Governance** — ✅ OTel traces, dashboards; RLS + audit; license manifests; profanity/NSFW options.

## 4) Milestones (~10–12 weeks)
- **Weeks 1–2**: Infra & schema; upload & proxy pipeline; probe/ffmpeg utilities.
- **Weeks 3–4**: Shot-worker, ASR-worker, beat tracker, face/logo/saliency; analysis UI and storyboard.
- **Weeks 5–6**: Music index + auto-pick; edit-worker (beat-snap); timeline & editor skeleton.
- **Weeks 7–8**: Captions (styles + burn-in), reframing (subject tracking), brand kits & graphics.
- **Weeks 9–10**: Render-worker (GPU), QC-worker, export-worker (presets, EDL/XML/JSON).
- **Weeks 11–12**: Performance hardening; load/chaos; beta pilot & polish.

## 5) Deliverables
- OpenAPI 3.1 spec + TypeScript SDK; Postman collection.
- Demo project with 60-min source → 15/30/60s & 9:16/16:9 variants.
- Sample brand kits; caption style presets.
- Playwright E2E + integration tests; QC report generator.
- SRE dashboards (latency, LUFS, failure rates) + runbooks.

## 6) Risks & Mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| ASR errors or timing drift | Medium/High | Better VAD/diarization; word-level align; manual nudge tools |
| Beat detection mismatch with music | Medium | BPM/key analysis; snap to nearest strong beats; manual bar markers |
| GPU/FFmpeg instability at scale | High | Job isolation; retries; DLQ; pinned driver versions; health checks |
| Caption safe-zone overlaps | Medium | Collision avoidance; preflight QC; auto reflow |
| Licensing compliance | High | License manifest; library gating; per-render audit trail |

## 7) Acceptance Criteria (V1)
- 30s trailer render (1080×1920 H.264) **< 90 s p95** (NVENC).
- Analysis for 60-min source **< 6 min p95**.
- Caption burn-in for 30s **< 15 s p95**; first preview after edit **< 10 s p95**.
- LUFS target −14 ± 0.5; no caption overlaps; no >2 black frames across transitions.
- “Editor time saved vs manual” ≥ 70% on pilot; ≥ 60% of drafts require no manual fixes.

## 8) Rollout
- Limited pilot with 2 agencies + 1 streamer; gather QC and latency benchmarks.
- Feature-flag music auto-pick and face/logo blur; expand to beta.
- GA with platform presets (TikTok/IG/YT/Twitter), documentation, and sample projects.