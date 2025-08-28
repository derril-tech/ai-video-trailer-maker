import asyncio
import json
import tempfile
import subprocess
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple
import structlog

import ffmpeg
from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel

from src.config.settings import get_settings
from src.core.logging import get_logger

logger = get_logger(__name__)
settings = get_settings()

render_router = APIRouter()


class RenderRequest(BaseModel):
    """Request model for video rendering."""
    project_id: str
    timeline_id: str
    asset_id: str
    output_format: str = "mp4"  # mp4, mov, avi, webm
    codec: str = "h264"  # h264, h265, av1, prores
    quality: str = "high"  # low, medium, high
    resolution: str = "1080p"  # 720p, 1080p, 4k
    aspect_ratio: str = "16:9"
    include_captions: bool = True
    include_graphics: bool = True
    audio_ducking: bool = True
    gpu_acceleration: bool = True


class RenderSegment(BaseModel):
    """Render segment model."""
    start_time: float
    end_time: float
    source_file: str
    transition: str = "cut"  # cut, fade, crossfade, wipe
    transition_duration: float = 0.5
    effects: List[str] = []
    audio_level: float = 1.0


class RenderProgress(BaseModel):
    """Render progress model."""
    render_id: str
    status: str  # queued, rendering, completed, failed
    progress: float  # 0-100
    current_frame: int
    total_frames: int
    estimated_time_remaining: Optional[float] = None
    error_message: Optional[str] = None


class RenderResult(BaseModel):
    """Render result model."""
    render_id: str
    output_file: str
    duration: float
    file_size: int
    resolution: str
    codec: str
    bitrate: int
    processing_time: float
    status: str


class VideoRenderer:
    """Video rendering with FFmpeg."""
    
    def __init__(self):
        self.logger = get_logger(__name__)
        self.ffmpeg_path = settings.ffmpeg_path
        self.gpu_enabled = settings.gpu_enabled
    
    async def render_video(
        self,
        segments: List[RenderSegment],
        output_path: str,
        output_format: str = "mp4",
        codec: str = "h264",
        quality: str = "high",
        resolution: str = "1080p",
        aspect_ratio: str = "16:9",
        include_captions: bool = True,
        include_graphics: bool = True,
        audio_ducking: bool = True,
        gpu_acceleration: bool = True
    ) -> RenderResult:
        """Render video from segments."""
        try:
            self.logger.info("Starting video render", 
                           output_path=output_path,
                           segment_count=len(segments))
            
            # Calculate output dimensions
            width, height = self._get_resolution_dimensions(resolution, aspect_ratio)
            
            # Build FFmpeg filter graph
            filter_graph = self._build_filter_graph(
                segments, width, height, include_captions, include_graphics, audio_ducking
            )
            
            # Configure output options
            output_options = self._get_output_options(
                output_format, codec, quality, gpu_acceleration
            )
            
            # Execute FFmpeg command
            start_time = asyncio.get_event_loop().time()
            
            await self._execute_ffmpeg(
                filter_graph, output_path, output_options
            )
            
            processing_time = asyncio.get_event_loop().time() - start_time
            
            # Get output file info
            file_info = await self._get_file_info(output_path)
            
            return RenderResult(
                render_id="",  # Will be set by caller
                output_file=output_path,
                duration=file_info.get("duration", 0),
                file_size=file_info.get("size", 0),
                resolution=resolution,
                codec=codec,
                bitrate=file_info.get("bitrate", 0),
                processing_time=processing_time,
                status="completed"
            )
            
        except Exception as e:
            self.logger.error("Video rendering failed", error=str(e), output_path=output_path)
            raise HTTPException(status_code=500, detail=f"Video rendering failed: {str(e)}")
    
    def _get_resolution_dimensions(self, resolution: str, aspect_ratio: str) -> Tuple[int, int]:
        """Get width and height for resolution and aspect ratio."""
        # Parse aspect ratio
        if aspect_ratio == "16:9":
            ratio = 16/9
        elif aspect_ratio == "9:16":
            ratio = 9/16
        elif aspect_ratio == "1:1":
            ratio = 1
        elif aspect_ratio == "4:5":
            ratio = 4/5
        else:
            ratio = 16/9  # Default
        
        # Get base dimensions
        if resolution == "720p":
            base_height = 720
        elif resolution == "1080p":
            base_height = 1080
        elif resolution == "4k":
            base_height = 2160
        else:
            base_height = 1080  # Default
        
        # Calculate width
        if ratio > 1:
            # Landscape
            width = int(base_height * ratio)
            height = base_height
        else:
            # Portrait
            width = base_height
            height = int(base_height / ratio)
        
        return width, height
    
    def _build_filter_graph(
        self,
        segments: List[RenderSegment],
        width: int,
        height: int,
        include_captions: bool,
        include_graphics: bool,
        audio_ducking: bool
    ) -> str:
        """Build FFmpeg filter graph for video rendering."""
        filters = []
        
        # Input streams
        for i, segment in enumerate(segments):
            filters.append(f"[{i}:v]scale={width}:{height}[v{i}]")
            filters.append(f"[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo[a{i}]")
        
        # Concatenate video streams
        video_inputs = "".join(f"[v{i}]" for i in range(len(segments)))
        filters.append(f"{video_inputs}concat=n={len(segments)}:v=1:a=0[outv]")
        
        # Concatenate audio streams
        audio_inputs = "".join(f"[a{i}]" for i in range(len(segments)))
        filters.append(f"{audio_inputs}concat=n={len(segments)}:v=0:a=1[outa]")
        
        # Add captions if requested
        if include_captions:
            filters.append("[outv]drawtext=text='Sample Caption':fontsize=24:fontcolor=white:box=1:boxcolor=black@0.5:x=(w-text_w)/2:y=h-th-10[outv]")
        
        # Add graphics if requested
        if include_graphics:
            filters.append("[outv]drawbox=y=0:color=black@0.3:width=iw:height=60:t=fill[outv]")
        
        # Audio ducking if requested
        if audio_ducking:
            filters.append("[outa]volume=0.8[outa]")
        
        return ";".join(filters)
    
    def _get_output_options(
        self,
        output_format: str,
        codec: str,
        quality: str,
        gpu_acceleration: bool
    ) -> Dict[str, Any]:
        """Get FFmpeg output options."""
        options = {}
        
        # Video codec
        if codec == "h264":
            if gpu_acceleration and self.gpu_enabled:
                options["vcodec"] = "h264_nvenc"  # NVIDIA GPU
            else:
                options["vcodec"] = "libx264"
            options["preset"] = "medium"
            options["crf"] = self._get_crf_value(quality)
        elif codec == "h265":
            if gpu_acceleration and self.gpu_enabled:
                options["vcodec"] = "hevc_nvenc"
            else:
                options["vcodec"] = "libx265"
            options["preset"] = "medium"
            options["crf"] = self._get_crf_value(quality)
        elif codec == "prores":
            options["vcodec"] = "prores_ks"
            options["profile"] = "3"  # ProRes 422
        
        # Audio codec
        options["acodec"] = "aac"
        options["b:a"] = "128k"
        
        # Container format
        if output_format == "mp4":
            options["f"] = "mp4"
            options["movflags"] = "+faststart"
        elif output_format == "mov":
            options["f"] = "mov"
        elif output_format == "webm":
            options["f"] = "webm"
        
        return options
    
    def _get_crf_value(self, quality: str) -> int:
        """Get CRF value for quality setting."""
        crf_values = {
            "low": 28,
            "medium": 23,
            "high": 18,
        }
        return crf_values.get(quality, 23)
    
    async def _execute_ffmpeg(
        self,
        filter_graph: str,
        output_path: str,
        output_options: Dict[str, Any]
    ):
        """Execute FFmpeg command."""
        try:
            # Build input arguments
            input_args = []
            for segment in segments:  # This should be passed as parameter
                input_args.extend(["-i", segment.source_file])
            
            # Build output arguments
            output_args = []
            for key, value in output_options.items():
                output_args.extend([f"-{key}", str(value)])
            
            # Add filter graph
            output_args.extend(["-filter_complex", filter_graph])
            
            # Add output mapping
            output_args.extend(["-map", "[outv]", "-map", "[outa]"])
            
            # Add output file
            output_args.append(output_path)
            
            # Execute command
            cmd = [self.ffmpeg_path] + input_args + output_args
            
            self.logger.info("Executing FFmpeg command", cmd=" ".join(cmd))
            
            process = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE
            )
            
            stdout, stderr = await process.communicate()
            
            if process.returncode != 0:
                raise RuntimeError(f"FFmpeg failed: {stderr.decode()}")
            
            self.logger.info("FFmpeg completed successfully")
            
        except Exception as e:
            self.logger.error("FFmpeg execution failed", error=str(e))
            raise
    
    async def _get_file_info(self, file_path: str) -> Dict[str, Any]:
        """Get file information using FFprobe."""
        try:
            cmd = [
                settings.ffprobe_path,
                "-v", "quiet",
                "-print_format", "json",
                "-show_format",
                "-show_streams",
                file_path
            ]
            
            process = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE
            )
            
            stdout, stderr = await process.communicate()
            
            if process.returncode != 0:
                raise RuntimeError(f"FFprobe failed: {stderr.decode()}")
            
            info = json.loads(stdout.decode())
            
            # Extract relevant information
            format_info = info.get("format", {})
            video_stream = next((s for s in info.get("streams", []) if s["codec_type"] == "video"), {})
            audio_stream = next((s for s in info.get("streams", []) if s["codec_type"] == "audio"), {})
            
            return {
                "duration": float(format_info.get("duration", 0)),
                "size": int(format_info.get("size", 0)),
                "bitrate": int(format_info.get("bit_rate", 0)),
                "width": int(video_stream.get("width", 0)),
                "height": int(video_stream.get("height", 0)),
                "video_codec": video_stream.get("codec_name", ""),
                "audio_codec": audio_stream.get("codec_name", ""),
            }
            
        except Exception as e:
            self.logger.error("Failed to get file info", error=str(e))
            return {}
    
    def get_render_presets(self) -> List[Dict[str, Any]]:
        """Get available render presets."""
        return [
            {
                "name": "YouTube HD",
                "description": "High quality for YouTube",
                "format": "mp4",
                "codec": "h264",
                "quality": "high",
                "resolution": "1080p",
                "aspect_ratio": "16:9",
            },
            {
                "name": "Instagram Story",
                "description": "Optimized for Instagram Stories",
                "format": "mp4",
                "codec": "h264",
                "quality": "medium",
                "resolution": "1080p",
                "aspect_ratio": "9:16",
            },
            {
                "name": "TikTok",
                "description": "Optimized for TikTok",
                "format": "mp4",
                "codec": "h264",
                "quality": "medium",
                "resolution": "1080p",
                "aspect_ratio": "9:16",
            },
            {
                "name": "ProRes Master",
                "description": "High quality master file",
                "format": "mov",
                "codec": "prores",
                "quality": "high",
                "resolution": "4k",
                "aspect_ratio": "16:9",
            },
        ]


# Global instance
video_renderer = VideoRenderer()


@render_router.post("/render", response_model=RenderResult)
async def render_video(
    request: RenderRequest,
    background_tasks: BackgroundTasks
) -> RenderResult:
    """Render video from timeline."""
    logger.info("Starting video render", project_id=request.project_id)
    
    try:
        # TODO: Get timeline and segments from database
        segments = []  # Placeholder
        
        # Create output path
        output_filename = f"render_{request.project_id}_{request.timeline_id}.{request.output_format}"
        output_path = f"/tmp/{output_filename}"
        
        # Render video
        result = await video_renderer.render_video(
            segments=segments,
            output_path=output_path,
            output_format=request.output_format,
            codec=request.codec,
            quality=request.quality,
            resolution=request.resolution,
            aspect_ratio=request.aspect_ratio,
            include_captions=request.include_captions,
            include_graphics=request.include_graphics,
            audio_ducking=request.audio_ducking,
            gpu_acceleration=request.gpu_acceleration
        )
        
        # Set render ID
        result.render_id = f"render_{request.project_id}_{request.timeline_id}"
        
        # Upload to S3
        background_tasks.add_task(upload_to_s3, output_path, result)
        
        return result
        
    except Exception as e:
        logger.error("Video rendering failed", error=str(e), project_id=request.project_id)
        raise HTTPException(status_code=500, detail=str(e))


@render_router.get("/presets")
async def get_render_presets() -> List[Dict[str, Any]]:
    """Get available render presets."""
    return video_renderer.get_render_presets()


@render_router.get("/progress/{render_id}")
async def get_render_progress(render_id: str) -> RenderProgress:
    """Get render progress."""
    # TODO: Get from database/Redis
    return RenderProgress(
        render_id=render_id,
        status="completed",
        progress=100.0,
        current_frame=1000,
        total_frames=1000
    )


async def upload_to_s3(output_path: str, result: RenderResult):
    """Upload rendered video to S3."""
    # TODO: Implement S3 upload
    logger.info("Uploading to S3", output_path=output_path)
