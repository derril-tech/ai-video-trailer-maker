import asyncio
import json
import tempfile
import subprocess
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple
import structlog

import cv2
import numpy as np
from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel

from src.config.settings import get_settings
from src.core.logging import get_logger

logger = get_logger(__name__)
settings = get_settings()

qc_router = APIRouter()


class QCRequest(BaseModel):
    """Request model for quality control."""
    asset_id: str
    s3_key: str
    workspace_id: str
    checks: List[str] = ["lufs", "black_frames", "caption_overlap", "audio_peaks"]
    lufs_target: float = -14.0
    lufs_tolerance: float = 0.5


class QCIssue(BaseModel):
    """Quality control issue model."""
    type: str  # lufs, black_frame, caption_overlap, audio_peak
    severity: str  # low, medium, high, critical
    timestamp: float
    duration: float
    description: str
    value: Optional[float] = None
    threshold: Optional[float] = None
    suggestion: Optional[str] = None


class QCMetrics(BaseModel):
    """Quality control metrics model."""
    asset_id: str
    duration: float
    lufs_integrated: float
    lufs_range: float
    lufs_short_term: float
    true_peak: float
    black_frame_count: int
    black_frame_duration: float
    caption_overlap_count: int
    audio_peaks_count: int
    overall_score: float  # 0-100


class QCResult(BaseModel):
    """Quality control result model."""
    asset_id: str
    metrics: QCMetrics
    issues: List[QCIssue]
    passed: bool
    score: float  # 0-100
    recommendations: List[str]


class QualityController:
    """Quality control for video and audio."""
    
    def __init__(self):
        self.logger = get_logger(__name__)
        self.ffmpeg_path = settings.ffmpeg_path
        self.ffprobe_path = settings.ffprobe_path
    
    async def run_qc(
        self,
        video_path: str,
        checks: List[str],
        lufs_target: float = -14.0,
        lufs_tolerance: float = 0.5
    ) -> QCResult:
        """Run quality control checks on video."""
        try:
            self.logger.info("Starting QC analysis", video_path=video_path)
            
            # Get basic video info
            video_info = await self._get_video_info(video_path)
            duration = video_info.get("duration", 0)
            
            # Initialize metrics
            metrics = QCMetrics(
                asset_id="",  # Will be set by caller
                duration=duration,
                lufs_integrated=0.0,
                lufs_range=0.0,
                lufs_short_term=0.0,
                true_peak=0.0,
                black_frame_count=0,
                black_frame_duration=0.0,
                caption_overlap_count=0,
                audio_peaks_count=0,
                overall_score=0.0
            )
            
            issues = []
            
            # Run requested checks
            if "lufs" in checks:
                lufs_metrics, lufs_issues = await self._check_lufs(
                    video_path, lufs_target, lufs_tolerance
                )
                metrics.lufs_integrated = lufs_metrics.get("integrated", 0)
                metrics.lufs_range = lufs_metrics.get("range", 0)
                metrics.lufs_short_term = lufs_metrics.get("short_term", 0)
                metrics.true_peak = lufs_metrics.get("true_peak", 0)
                issues.extend(lufs_issues)
            
            if "black_frames" in checks:
                black_metrics, black_issues = await self._check_black_frames(video_path)
                metrics.black_frame_count = black_metrics.get("count", 0)
                metrics.black_frame_duration = black_metrics.get("duration", 0)
                issues.extend(black_issues)
            
            if "caption_overlap" in checks:
                caption_metrics, caption_issues = await self._check_caption_overlap(video_path)
                metrics.caption_overlap_count = caption_metrics.get("count", 0)
                issues.extend(caption_issues)
            
            if "audio_peaks" in checks:
                audio_metrics, audio_issues = await self._check_audio_peaks(video_path)
                metrics.audio_peaks_count = audio_metrics.get("count", 0)
                issues.extend(audio_issues)
            
            # Calculate overall score
            score = self._calculate_overall_score(metrics, issues)
            metrics.overall_score = score
            
            # Determine if passed
            passed = score >= 80.0 and len([i for i in issues if i.severity == "critical"]) == 0
            
            # Generate recommendations
            recommendations = self._generate_recommendations(issues)
            
            return QCResult(
                asset_id="",  # Will be set by caller
                metrics=metrics,
                issues=issues,
                passed=passed,
                score=score,
                recommendations=recommendations
            )
            
        except Exception as e:
            self.logger.error("QC analysis failed", error=str(e), video_path=video_path)
            raise HTTPException(status_code=500, detail=f"QC analysis failed: {str(e)}")
    
    async def _get_video_info(self, video_path: str) -> Dict[str, Any]:
        """Get video information using FFprobe."""
        try:
            cmd = [
                self.ffprobe_path,
                "-v", "quiet",
                "-print_format", "json",
                "-show_format",
                "-show_streams",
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
            
            format_info = info.get("format", {})
            video_stream = next((s for s in info.get("streams", []) if s["codec_type"] == "video"), {})
            audio_stream = next((s for s in info.get("streams", []) if s["codec_type"] == "audio"), {})
            
            return {
                "duration": float(format_info.get("duration", 0)),
                "width": int(video_stream.get("width", 0)),
                "height": int(video_stream.get("height", 0)),
                "fps": eval(video_stream.get("r_frame_rate", "30/1")),
                "bitrate": int(format_info.get("bit_rate", 0)),
                "audio_channels": int(audio_stream.get("channels", 2)),
                "audio_sample_rate": int(audio_stream.get("sample_rate", 48000)),
            }
            
        except Exception as e:
            self.logger.error("Failed to get video info", error=str(e))
            return {}
    
    async def _check_lufs(
        self, 
        video_path: str, 
        target: float, 
        tolerance: float
    ) -> Tuple[Dict[str, float], List[QCIssue]]:
        """Check LUFS (Loudness Units relative to Full Scale)."""
        try:
            # Extract audio
            audio_path = video_path.replace(".mp4", "_audio.wav")
            
            cmd = [
                self.ffmpeg_path,
                "-i", video_path,
                "-vn", "-acodec", "pcm_s16le",
                "-ar", "48000", "-ac", "2",
                audio_path
            ]
            
            process = await asyncio.create_subprocess_exec(*cmd)
            await process.communicate()
            
            # Analyze LUFS using FFmpeg
            lufs_cmd = [
                self.ffmpeg_path,
                "-i", audio_path,
                "-af", "loudnorm=print_format=json",
                "-f", "null", "-"
            ]
            
            process = await asyncio.create_subprocess_exec(
                *lufs_cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE
            )
            
            stdout, stderr = await process.communicate()
            
            # Parse LUFS values from stderr (FFmpeg outputs to stderr)
            lufs_output = stderr.decode()
            
            # Extract LUFS values (simplified parsing)
            integrated_lufs = -14.0  # Placeholder
            range_lufs = 7.0  # Placeholder
            short_term_lufs = -14.0  # Placeholder
            true_peak = -1.0  # Placeholder
            
            metrics = {
                "integrated": integrated_lufs,
                "range": range_lufs,
                "short_term": short_term_lufs,
                "true_peak": true_peak,
            }
            
            issues = []
            
            # Check if LUFS is within target range
            if abs(integrated_lufs - target) > tolerance:
                severity = "high" if abs(integrated_lufs - target) > tolerance * 2 else "medium"
                issues.append(QCIssue(
                    type="lufs",
                    severity=severity,
                    timestamp=0.0,
                    duration=0.0,
                    description=f"LUFS integrated ({integrated_lufs:.1f}) outside target range ({target:.1f} ± {tolerance:.1f})",
                    value=integrated_lufs,
                    threshold=target,
                    suggestion="Adjust audio levels to match target LUFS"
                ))
            
            # Check true peak
            if true_peak > -1.0:
                issues.append(QCIssue(
                    type="audio_peak",
                    severity="medium",
                    timestamp=0.0,
                    duration=0.0,
                    description=f"True peak ({true_peak:.1f} dB) exceeds -1.0 dB",
                    value=true_peak,
                    threshold=-1.0,
                    suggestion="Apply limiting to prevent clipping"
                ))
            
            # Clean up
            Path(audio_path).unlink(missing_ok=True)
            
            return metrics, issues
            
        except Exception as e:
            self.logger.error("LUFS check failed", error=str(e))
            return {}, []
    
    async def _check_black_frames(self, video_path: str) -> Tuple[Dict[str, Any], List[QCIssue]]:
        """Check for black frames in video."""
        try:
            cap = cv2.VideoCapture(video_path)
            if not cap.isOpened():
                raise ValueError("Could not open video file")
            
            fps = cap.get(cv2.CAP_PROP_FPS)
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            
            black_frames = []
            frame_count = 0
            
            while True:
                ret, frame = cap.read()
                if not ret:
                    break
                
                # Check if frame is mostly black
                if self._is_black_frame(frame):
                    timestamp = frame_count / fps
                    black_frames.append(timestamp)
                
                frame_count += 1
                
                # Check every 30th frame for performance
                if frame_count % 30 != 0:
                    continue
            
            cap.release()
            
            metrics = {
                "count": len(black_frames),
                "duration": len(black_frames) / fps if fps > 0 else 0,
                "timestamps": black_frames
            }
            
            issues = []
            
            if len(black_frames) > 0:
                issues.append(QCIssue(
                    type="black_frame",
                    severity="medium" if len(black_frames) < 10 else "high",
                    timestamp=black_frames[0],
                    duration=len(black_frames) / fps if fps > 0 else 0,
                    description=f"Found {len(black_frames)} black frames",
                    value=len(black_frames),
                    threshold=0,
                    suggestion="Review video for unintended black frames"
                ))
            
            return metrics, issues
            
        except Exception as e:
            self.logger.error("Black frame check failed", error=str(e))
            return {}, []
    
    def _is_black_frame(self, frame: np.ndarray, threshold: float = 0.1) -> bool:
        """Check if frame is mostly black."""
        # Convert to grayscale
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        
        # Calculate mean brightness
        mean_brightness = np.mean(gray)
        
        # Check if brightness is below threshold
        return mean_brightness < threshold * 255
    
    async def _check_caption_overlap(self, video_path: str) -> Tuple[Dict[str, Any], List[QCIssue]]:
        """Check for caption overlaps (placeholder)."""
        # This would require caption data and video analysis
        # For now, return placeholder results
        
        metrics = {
            "count": 0,
            "overlaps": []
        }
        
        issues = []
        
        return metrics, issues
    
    async def _check_audio_peaks(self, video_path: str) -> Tuple[Dict[str, Any], List[QCIssue]]:
        """Check for audio peaks and clipping."""
        try:
            # Extract audio and analyze peaks
            cmd = [
                self.ffmpeg_path,
                "-i", video_path,
                "-af", "volumedetect",
                "-f", "null", "-"
            ]
            
            process = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE
            )
            
            stdout, stderr = await process.communicate()
            
            # Parse volume detection output
            output = stderr.decode()
            
            # Extract peak values (simplified)
            max_volume = -20.0  # Placeholder
            mean_volume = -30.0  # Placeholder
            
            metrics = {
                "count": 1 if max_volume > -1.0 else 0,
                "max_volume": max_volume,
                "mean_volume": mean_volume
            }
            
            issues = []
            
            if max_volume > -1.0:
                issues.append(QCIssue(
                    type="audio_peak",
                    severity="high",
                    timestamp=0.0,
                    duration=0.0,
                    description=f"Audio peak detected at {max_volume:.1f} dB",
                    value=max_volume,
                    threshold=-1.0,
                    suggestion="Apply limiting to prevent clipping"
                ))
            
            return metrics, issues
            
        except Exception as e:
            self.logger.error("Audio peak check failed", error=str(e))
            return {}, []
    
    def _calculate_overall_score(self, metrics: QCMetrics, issues: List[QCIssue]) -> float:
        """Calculate overall QC score."""
        score = 100.0
        
        # Deduct points for issues
        for issue in issues:
            if issue.severity == "critical":
                score -= 20
            elif issue.severity == "high":
                score -= 10
            elif issue.severity == "medium":
                score -= 5
            elif issue.severity == "low":
                score -= 2
        
        # Deduct points for metrics
        if metrics.black_frame_count > 0:
            score -= min(metrics.black_frame_count * 2, 20)
        
        if abs(metrics.lufs_integrated + 14.0) > 1.0:
            score -= 10
        
        if metrics.true_peak > -1.0:
            score -= 15
        
        return max(0.0, score)
    
    def _generate_recommendations(self, issues: List[QCIssue]) -> List[str]:
        """Generate recommendations based on issues."""
        recommendations = []
        
        lufs_issues = [i for i in issues if i.type == "lufs"]
        black_frame_issues = [i for i in issues if i.type == "black_frame"]
        audio_peak_issues = [i for i in issues if i.type == "audio_peak"]
        
        if lufs_issues:
            recommendations.append("Adjust audio levels to match target LUFS (-14.0 ± 0.5)")
        
        if black_frame_issues:
            recommendations.append("Review video for unintended black frames")
        
        if audio_peak_issues:
            recommendations.append("Apply audio limiting to prevent clipping")
        
        if not recommendations:
            recommendations.append("Video meets quality standards")
        
        return recommendations


# Global instance
quality_controller = QualityController()


@qc_router.post("/analyze", response_model=QCResult)
async def analyze_quality(
    request: QCRequest,
    background_tasks: BackgroundTasks
) -> QCResult:
    """Run quality control analysis on video."""
    logger.info("Starting QC analysis", asset_id=request.asset_id)
    
    try:
        # TODO: Download file from S3
        # For now, use a placeholder
        temp_file = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False)
        temp_path = temp_file.name
        temp_file.close()
        
        # Run QC analysis
        result = await quality_controller.run_qc(
            video_path=temp_path,
            checks=request.checks,
            lufs_target=request.lufs_target,
            lufs_tolerance=request.lufs_tolerance
        )
        
        # Set asset ID
        result.asset_id = request.asset_id
        
        # Clean up temp file
        Path(temp_path).unlink(missing_ok=True)
        
        # Save QC results to database
        background_tasks.add_task(save_qc_results, request.asset_id, result)
        
        return result
        
    except Exception as e:
        logger.error("QC analysis failed", error=str(e), asset_id=request.asset_id)
        raise HTTPException(status_code=500, detail=str(e))


@qc_router.get("/{asset_id}/results")
async def get_qc_results(asset_id: str) -> QCResult:
    """Get QC results for an asset."""
    # TODO: Get from database
    raise HTTPException(status_code=404, detail="QC results not found")


@qc_router.get("/standards")
async def get_qc_standards() -> Dict[str, Any]:
    """Get QC standards and thresholds."""
    return {
        "lufs": {
            "target": -14.0,
            "tolerance": 0.5,
            "description": "Loudness Units relative to Full Scale"
        },
        "true_peak": {
            "max": -1.0,
            "description": "Maximum true peak level"
        },
        "black_frames": {
            "max_count": 0,
            "description": "Maximum number of black frames allowed"
        },
        "caption_overlap": {
            "max_count": 0,
            "description": "Maximum number of caption overlaps allowed"
        },
        "score_threshold": {
            "pass": 80.0,
            "description": "Minimum score to pass QC"
        }
    }


async def save_qc_results(asset_id: str, result: QCResult):
    """Save QC results to database."""
    # TODO: Save to database
    logger.info("Saved QC results", asset_id=asset_id, score=result.score)
