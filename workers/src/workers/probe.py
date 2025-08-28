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

probe_router = APIRouter()


class ProbeRequest(BaseModel):
    """Request model for video probing."""
    asset_id: str
    s3_key: str
    workspace_id: str
    generate_proxy: bool = True
    extract_keyframes: bool = True
    analyze_audio: bool = True


class VideoMetadata(BaseModel):
    """Video metadata model."""
    duration: float
    width: int
    height: int
    fps: float
    bitrate: int
    codec: str
    pixel_format: str
    aspect_ratio: str
    color_space: Optional[str] = None
    color_range: Optional[str] = None


class AudioMetadata(BaseModel):
    """Audio metadata model."""
    duration: float
    sample_rate: int
    channels: int
    bitrate: int
    codec: str
    language: Optional[str] = None


class Keyframe(BaseModel):
    """Keyframe model."""
    timestamp: float
    pts: int
    pts_time: float
    pkt_dts: int
    pkt_dts_time: float
    pkt_duration: int
    pkt_duration_time: float
    pkt_size: int


class ProbeResult(BaseModel):
    """Probe result model."""
    asset_id: str
    video_metadata: VideoMetadata
    audio_metadata: Optional[AudioMetadata] = None
    keyframes: List[Keyframe]
    proxy_s3_key: Optional[str] = None
    processing_status: str


class VideoProber:
    """Video probing and metadata extraction."""
    
    def __init__(self):
        self.logger = get_logger(__name__)
        self.ffmpeg_path = settings.ffmpeg_path
        self.ffprobe_path = settings.ffprobe_path
    
    async def probe_video(
        self,
        video_path: str,
        generate_proxy: bool = True,
        extract_keyframes: bool = True,
        analyze_audio: bool = True
    ) -> ProbeResult:
        """Probe video file and extract metadata."""
        try:
            self.logger.info("Starting video probe", video_path=video_path)
            
            # Get basic video info
            video_info = await self._get_video_info(video_path)
            
            # Extract video metadata
            video_metadata = self._extract_video_metadata(video_info)
            
            # Extract audio metadata if requested
            audio_metadata = None
            if analyze_audio:
                audio_metadata = self._extract_audio_metadata(video_info)
            
            # Extract keyframes if requested
            keyframes = []
            if extract_keyframes:
                keyframes = await self._extract_keyframes(video_path)
            
            # Generate proxy if requested
            proxy_s3_key = None
            if generate_proxy:
                proxy_s3_key = await self._generate_proxy(video_path, video_metadata)
            
            return ProbeResult(
                asset_id="",  # Will be set by caller
                video_metadata=video_metadata,
                audio_metadata=audio_metadata,
                keyframes=keyframes,
                proxy_s3_key=proxy_s3_key,
                processing_status="completed"
            )
            
        except Exception as e:
            self.logger.error("Video probing failed", error=str(e), video_path=video_path)
            raise HTTPException(status_code=500, detail=f"Video probing failed: {str(e)}")
    
    async def _get_video_info(self, video_path: str) -> Dict[str, Any]:
        """Get comprehensive video information using FFprobe."""
        try:
            cmd = [
                self.ffprobe_path,
                "-v", "quiet",
                "-print_format", "json",
                "-show_format",
                "-show_streams",
                "-show_frames",
                "-select_streams", "v:0",
                video_path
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
            
            self.logger.info("Video info extracted", 
                           duration=info.get("format", {}).get("duration", 0),
                           streams=len(info.get("streams", [])))
            
            return info
            
        except Exception as e:
            self.logger.error("Failed to get video info", error=str(e))
            raise
    
    def _extract_video_metadata(self, video_info: Dict[str, Any]) -> VideoMetadata:
        """Extract video metadata from FFprobe output."""
        format_info = video_info.get("format", {})
        video_stream = next((s for s in video_info.get("streams", []) if s["codec_type"] == "video"), {})
        
        # Calculate aspect ratio
        width = int(video_stream.get("width", 0))
        height = int(video_stream.get("height", 0))
        aspect_ratio = self._calculate_aspect_ratio(width, height)
        
        # Calculate FPS
        fps_str = video_stream.get("r_frame_rate", "30/1")
        fps = eval(fps_str) if "/" in fps_str else float(fps_str)
        
        return VideoMetadata(
            duration=float(format_info.get("duration", 0)),
            width=width,
            height=height,
            fps=fps,
            bitrate=int(format_info.get("bit_rate", 0)),
            codec=video_stream.get("codec_name", ""),
            pixel_format=video_stream.get("pix_fmt", ""),
            aspect_ratio=aspect_ratio,
            color_space=video_stream.get("color_space"),
            color_range=video_stream.get("color_range")
        )
    
    def _extract_audio_metadata(self, video_info: Dict[str, Any]) -> Optional[AudioMetadata]:
        """Extract audio metadata from FFprobe output."""
        audio_stream = next((s for s in video_info.get("streams", []) if s["codec_type"] == "audio"), None)
        
        if not audio_stream:
            return None
        
        format_info = video_info.get("format", {})
        
        return AudioMetadata(
            duration=float(format_info.get("duration", 0)),
            sample_rate=int(audio_stream.get("sample_rate", 48000)),
            channels=int(audio_stream.get("channels", 2)),
            bitrate=int(format_info.get("bit_rate", 0)),
            codec=audio_stream.get("codec_name", ""),
            language=audio_stream.get("tags", {}).get("language")
        )
    
    def _calculate_aspect_ratio(self, width: int, height: int) -> str:
        """Calculate aspect ratio from width and height."""
        if width == 0 or height == 0:
            return "16:9"  # Default
        
        # Find greatest common divisor
        def gcd(a, b):
            while b:
                a, b = b, a % b
            return a
        
        divisor = gcd(width, height)
        w = width // divisor
        h = height // divisor
        
        return f"{w}:{h}"
    
    async def _extract_keyframes(self, video_path: str) -> List[Keyframe]:
        """Extract keyframe information from video."""
        try:
            cmd = [
                self.ffprobe_path,
                "-v", "quiet",
                "-select_streams", "v:0",
                "-show_entries", "frame=pict_type,pts,pts_time,pkt_dts,pkt_dts_time,pkt_duration,pkt_duration_time,pkt_size",
                "-of", "json",
                video_path
            ]
            
            process = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE
            )
            
            stdout, stderr = await process.communicate()
            
            if process.returncode != 0:
                raise RuntimeError(f"FFprobe keyframe extraction failed: {stderr.decode()}")
            
            frames_data = json.loads(stdout.decode())
            keyframes = []
            
            for frame in frames_data.get("frames", []):
                # Only include I-frames (keyframes)
                if frame.get("pict_type") == "I":
                    keyframe = Keyframe(
                        timestamp=float(frame.get("pts_time", 0)),
                        pts=int(frame.get("pts", 0)),
                        pts_time=float(frame.get("pts_time", 0)),
                        pkt_dts=int(frame.get("pkt_dts", 0)),
                        pkt_dts_time=float(frame.get("pkt_dts_time", 0)),
                        pkt_duration=int(frame.get("pkt_duration", 0)),
                        pkt_duration_time=float(frame.get("pkt_duration_time", 0)),
                        pkt_size=int(frame.get("pkt_size", 0))
                    )
                    keyframes.append(keyframe)
            
            self.logger.info("Keyframes extracted", count=len(keyframes))
            return keyframes
            
        except Exception as e:
            self.logger.error("Keyframe extraction failed", error=str(e))
            return []
    
    async def _generate_proxy(self, video_path: str, video_metadata: VideoMetadata) -> Optional[str]:
        """Generate a low-resolution proxy for faster processing."""
        try:
            # Create proxy filename
            proxy_filename = f"proxy_{Path(video_path).stem}.mp4"
            proxy_path = f"/tmp/{proxy_filename}"
            
            # Calculate proxy dimensions (maintain aspect ratio)
            max_width = 640
            max_height = 360
            
            if video_metadata.width > video_metadata.height:
                # Landscape
                proxy_width = max_width
                proxy_height = int(max_width / (video_metadata.width / video_metadata.height))
            else:
                # Portrait
                proxy_height = max_height
                proxy_width = int(max_height * (video_metadata.width / video_metadata.height))
            
            # Generate proxy using FFmpeg
            cmd = [
                self.ffmpeg_path,
                "-i", video_path,
                "-vf", f"scale={proxy_width}:{proxy_height}",
                "-c:v", "libx264",
                "-preset", "fast",
                "-crf", "28",
                "-c:a", "aac",
                "-b:a", "128k",
                "-y",  # Overwrite output file
                proxy_path
            ]
            
            self.logger.info("Generating proxy", 
                           original_size=f"{video_metadata.width}x{video_metadata.height}",
                           proxy_size=f"{proxy_width}x{proxy_height}")
            
            process = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE
            )
            
            stdout, stderr = await process.communicate()
            
            if process.returncode != 0:
                raise RuntimeError(f"Proxy generation failed: {stderr.decode()}")
            
            # TODO: Upload to S3 and return S3 key
            # For now, return the local path
            proxy_s3_key = f"proxies/{proxy_filename}"
            
            self.logger.info("Proxy generated successfully", proxy_path=proxy_path)
            return proxy_s3_key
            
        except Exception as e:
            self.logger.error("Proxy generation failed", error=str(e))
            return None
    
    def get_supported_formats(self) -> List[Dict[str, Any]]:
        """Get list of supported video formats."""
        return [
            {
                "format": "mp4",
                "extensions": [".mp4", ".m4v"],
                "codecs": ["h264", "h265", "av1"],
                "description": "MPEG-4 container"
            },
            {
                "format": "mov",
                "extensions": [".mov", ".qt"],
                "codecs": ["h264", "h265", "prores"],
                "description": "QuickTime container"
            },
            {
                "format": "avi",
                "extensions": [".avi"],
                "codecs": ["h264", "mpeg4"],
                "description": "Audio Video Interleave"
            },
            {
                "format": "mkv",
                "extensions": [".mkv"],
                "codecs": ["h264", "h265", "av1"],
                "description": "Matroska container"
            },
            {
                "format": "webm",
                "extensions": [".webm"],
                "codecs": ["vp8", "vp9", "av1"],
                "description": "WebM container"
            }
        ]


# Global instance
video_prober = VideoProber()


@probe_router.post("/probe", response_model=ProbeResult)
async def probe_video(
    request: ProbeRequest,
    background_tasks: BackgroundTasks
) -> ProbeResult:
    """Probe video file and extract metadata."""
    logger.info("Starting video probe", asset_id=request.asset_id)
    
    try:
        # TODO: Download file from S3
        # For now, use a placeholder
        temp_file = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False)
        temp_path = temp_file.name
        temp_file.close()
        
        # Probe video
        result = await video_prober.probe_video(
            video_path=temp_path,
            generate_proxy=request.generate_proxy,
            extract_keyframes=request.extract_keyframes,
            analyze_audio=request.analyze_audio
        )
        
        # Set asset ID
        result.asset_id = request.asset_id
        
        # Clean up temp file
        Path(temp_path).unlink(missing_ok=True)
        
        # Save probe results to database
        background_tasks.add_task(save_probe_results, request.asset_id, result)
        
        return result
        
    except Exception as e:
        logger.error("Video probing failed", error=str(e), asset_id=request.asset_id)
        raise HTTPException(status_code=500, detail=str(e))


@probe_router.get("/formats")
async def get_supported_formats() -> List[Dict[str, Any]]:
    """Get supported video formats."""
    return video_prober.get_supported_formats()


@probe_router.get("/{asset_id}/metadata")
async def get_video_metadata(asset_id: str) -> ProbeResult:
    """Get video metadata for an asset."""
    # TODO: Get from database
    raise HTTPException(status_code=404, detail="Video metadata not found")


async def save_probe_results(asset_id: str, result: ProbeResult):
    """Save probe results to database."""
    # TODO: Save to database
    logger.info("Saved probe results", asset_id=asset_id, keyframe_count=len(result.keyframes))
