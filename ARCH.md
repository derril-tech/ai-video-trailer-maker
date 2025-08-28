# AI Video Trailer Maker — Architecture (V1)

## 1) System Overview
**Frontend/BFF:** Next.js 14 (Vercel) — Server Actions for signed uploads; SSR for review/editor; ISR for share links.  
**API Gateway:** NestJS (Node 20) — REST **/v1** with OpenAPI 3.1, Zod validation, Problem+JSON, RBAC (Casbin), RLS, Idempotency‑Key + Request‑ID.  
**Workers (Python 3.11 + FastAPI):**
- **probe-worker** (ffprobe, keyframes, mezzanine proxy)
- **shot-worker** (scene/shot detect, HSV + ML)
- **asr-worker** (ASR/diarization, profanity mask)
- **vision-worker** (faces/logos/saliency)
- **score-worker** (highlight scoring)
- **music-worker** (BPM/key, beat grid, auto-pick, licenses)
- **edit-worker** (edit plan, beat-snap cuts, transitions)
- **caption-worker** (SRT/VTT + burn-in styles)
- **render-worker** (FFmpeg complex graphs; GPU accel; multi-aspect)
- **qc-worker** (LUFS/black frames/caption overlap)
- **export-worker** (muxing, presets, EDL/XML, JSON bundle)

**Event Bus/Queues:** NATS (`video.ingest`, `shot.detect`, `asr.make`, `vision.run`, `score.rank`, `music.pick`, `edit.plan`, `caption.make`, `render.make`, `qc.check`, `export.make`) + Redis Streams DLQ; Celery/RQ orchestration.  
**Datastores:** Postgres 16 (projects/timelines/captions/music/licenses), S3/R2 (sources/proxies/renders/sidecars), Redis (job state/cache); optional ClickHouse (analytics), Elasticsearch (caption search).  
**Compute:** FFmpeg with NVENC/VAAPI; optional GPU for vision models.  
**Observability:** OpenTelemetry + Prometheus/Grafana; Sentry.  
**Security:** TLS/HSTS/CSP, KMS, signed URLs; Postgres RLS; audit logs; license manifests; profanity/NSFW controls; face/logo blur.

## 2) Data Model (summary)
- **Tenancy:** orgs, users, workspaces, memberships (roles owner/admin/editor/viewer).  
- **Media/Analysis:** assets, shots, beats, captions, faces, logos.  
- **Music:** music_tracks (bpm/key/energy, license json).  
- **Projects/Timelines:** projects, timelines (aspect/duration/bpm/music), cuts (src/dst time, transition), graphics (intro/lower-third/CTA/logo).  
- **Renders/Exports:** renders (preset, codec, LUFS, QC), exports (kind, s3_key, meta).  
- **Audit:** audit_log.

**Invariants**
- RLS by workspace; timelines produce new versions on edit.  
- Every render has QC metrics; exports embed license & brand kit snapshot.  
- Caption segments cannot overlap and must pass safe-zone checks.

## 3) Key Flows

### 3.1 Ingest & Analyze
1. Upload or pull from S3/Drive/link → probe → create mezz/proxy → extract keyframes/waveform.  
2. Run shot detection, ASR/diarization (timestamps), beat tracking/BPM, faces/logos/saliency → persist tracks.

### 3.2 Score & Plan
1. **score-worker** blends features (speech importance, emotion peaks, faces on screen, motion/FX spikes, audience reactions) → ranked segments.  
2. **edit-worker** picks segments to fill target duration with pacing curve (hook→build→payoff→CTA); snap cuts to beat grid; set transitions.

### 3.3 Captions, Reframe & Graphics
1. **caption-worker** generates/ingests SRT/VTT; applies style templates; supports translation and burn-in.  
2. Smart reframing using subject tracking for 9:16/1:1/4:5; safe-zone & collision checks.  
3. Brand kits define fonts/colors/positions; graphics timeline inserts intros/outros/CTAs.

### 3.4 Render, QC & Export
1. **render-worker** builds FFmpeg graphs: trims, transitions, scale/reframe, overlay (captions/graphics), audio duck/sidechain; parallelize per variant/aspect.  
2. **qc-worker** measures LUFS (−14 ± 0.5), detects black frames and caption overlaps; auto-fix or flag.  
3. **export-worker** creates H.264/H.265/AV1 MP4, ProRes MOV, GIF snippets; EDL/XML; JSON timeline bundle; signed URLs.

## 4) API Surface (/v1)
- **Auth/Users:** login/refresh/me/usage.  
- **Assets:** `POST /assets/upload`, `GET /assets/:id`, `POST /assets/:id/analyze`.  
- **Projects/Timelines:** `POST /projects`, `POST /timelines`, `GET /timelines/:id`.  
- **Generation:** `POST /generate/editplan`, `POST /generate/captions`, `POST /generate/variants`.  
- **Render/Export:** `POST /render`, `POST /export/bundle`.  

**Conventions:** Idempotency‑Key; cursor pagination; Problem+JSON; SSE for long jobs.

## 5) Observability & SLOs
- **Spans:** ffprobe.meta, shot.detect, asr.run, beat.track, edit.plan, caption.render, ffmpeg.render, qc.check, export.bundle.  
- **Targets:** Analysis (60‑min) < 6 min p95; 30s 1080×1920 render < 90 s p95; caption burn‑in < 15 s p95; first preview < 10 s p95.  
- **Metrics:** WER estimate, render p95 per preset, LUFS deviation, failure rates.

## 6) Security & Governance
- Tenant isolation with RLS; RBAC via Casbin.  
- Signed URLs (short TTL), KMS‑wrapped secrets.  
- License manifests (music/SFX/templates) attached to renders/exports.  
- Profanity/NSFW filters; optional face/logo blur.  
- Audit trail; DSR/export/delete endpoints.

## 7) Performance & Scaling
- Mezzanine proxies for fast analysis; reuse ASR/shot results across variants.  
- GPU NVENC for transcode; parallel renders per aspect; cache beat grids.  
- DLQ + retries with jitter; capacity-aware scheduling.  
- CDN for previews/renders; resumable uploads/downloads.

## 8) Accessibility & i18n
- Keyboard cut/jog controls (J/K/L; I/O marks).  
- ARIA labels on timeline & caption rows; high-contrast colorways.  
- Multilingual captions; RTL support; locale-aware subtitle styling.