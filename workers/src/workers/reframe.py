import asyncio
import json
import tempfile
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

reframe_router = APIRouter()


class ReframeRequest(BaseModel):
    """Request model for smart reframing."""
    asset_id: str
    s3_key: str
    workspace_id: str
    target_aspect_ratio: str  # "16:9", "9:16", "1:1", "4:5"
    subject_tracking: bool = True
    safe_zone_margin: float = 0.1
    quality: str = "high"  # "low", "medium", "high"


class ReframeRegion(BaseModel):
    """Reframe region model."""
    start_time: float
    end_time: float
    x: float
    y: float
    width: float
    height: float
    confidence: float
    subject_type: str  # "face", "object", "motion"


class ReframeResult(BaseModel):
    """Reframe result model."""
    asset_id: str
    target_aspect_ratio: str
    regions: List[ReframeRegion]
    processing_status: str
    output_s3_key: Optional[str] = None


class SmartReframer:
    """Smart reframing with subject tracking."""
    
    def __init__(self):
        self.logger = get_logger(__name__)
        self.face_cascade = None
        self._load_models()
    
    def _load_models(self):
        """Load OpenCV models for detection."""
        try:
            # Load face detection cascade
            self.face_cascade = cv2.CascadeClassifier(
                cv2.data.haarcascades + 'haarcascade_frontalface_default.xml'
            )
            self.logger.info("Face detection model loaded")
        except Exception as e:
            self.logger.error("Failed to load detection models", error=str(e))
            raise
    
    async def reframe_video(
        self,
        video_path: str,
        target_aspect_ratio: str,
        subject_tracking: bool = True,
        safe_zone_margin: float = 0.1
    ) -> ReframeResult:
        """Reframe video to target aspect ratio with smart cropping."""
        try:
            self.logger.info("Starting video reframing", 
                           video_path=video_path, 
                           target_aspect_ratio=target_aspect_ratio)
            
            # Parse aspect ratio
            target_ratio = self._parse_aspect_ratio(target_aspect_ratio)
            
            # Open video
            cap = cv2.VideoCapture(video_path)
            if not cap.isOpened():
                raise ValueError("Could not open video file")
            
            # Get video properties
            fps = cap.get(cv2.CAP_PROP_FPS)
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            original_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            original_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            
            # Calculate target dimensions
            target_width, target_height = self._calculate_target_dimensions(
                original_width, original_height, target_ratio
            )
            
            # Process frames and track subjects
            regions = []
            frame_count = 0
            
            while True:
                ret, frame = cap.read()
                if not ret:
                    break
                
                current_time = frame_count / fps
                
                # Detect subjects in frame
                if subject_tracking:
                    frame_regions = await self._detect_subjects(frame, current_time)
                    regions.extend(frame_regions)
                else:
                    # Use center crop
                    center_region = self._calculate_center_crop(
                        frame, target_width, target_height, current_time
                    )
                    regions.append(center_region)
                
                frame_count += 1
                
                # Log progress every 100 frames
                if frame_count % 100 == 0:
                    self.logger.info("Reframing progress", 
                                   frame=frame_count, 
                                   total=total_frames,
                                   progress=f"{frame_count/total_frames*100:.1f}%")
            
            cap.release()
            
            # Smooth regions for consistent reframing
            smoothed_regions = self._smooth_regions(regions, fps)
            
            # Apply safe zone margins
            final_regions = self._apply_safe_zone(smoothed_regions, safe_zone_margin)
            
            return ReframeResult(
                asset_id="",  # Will be set by caller
                target_aspect_ratio=target_aspect_ratio,
                regions=final_regions,
                processing_status="completed"
            )
            
        except Exception as e:
            self.logger.error("Video reframing failed", error=str(e), video_path=video_path)
            raise HTTPException(status_code=500, detail=f"Video reframing failed: {str(e)}")
    
    def _parse_aspect_ratio(self, aspect_ratio: str) -> float:
        """Parse aspect ratio string to float."""
        ratios = {
            "16:9": 16/9,
            "9:16": 9/16,
            "1:1": 1,
            "4:5": 4/5,
        }
        
        if aspect_ratio not in ratios:
            raise ValueError(f"Unsupported aspect ratio: {aspect_ratio}")
        
        return ratios[aspect_ratio]
    
    def _calculate_target_dimensions(
        self, 
        original_width: int, 
        original_height: int, 
        target_ratio: float
    ) -> Tuple[int, int]:
        """Calculate target dimensions while maintaining quality."""
        original_ratio = original_width / original_height
        
        if target_ratio > original_ratio:
            # Target is wider - crop height
            target_width = original_width
            target_height = int(original_width / target_ratio)
        else:
            # Target is taller - crop width
            target_height = original_height
            target_width = int(original_height * target_ratio)
        
        return target_width, target_height
    
    async def _detect_subjects(self, frame: np.ndarray, timestamp: float) -> List[ReframeRegion]:
        """Detect subjects in frame."""
        regions = []
        
        # Convert to grayscale for detection
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        
        # Detect faces
        faces = self.face_cascade.detectMultiScale(
            gray, 
            scaleFactor=1.1, 
            minNeighbors=5, 
            minSize=(30, 30)
        )
        
        for (x, y, w, h) in faces:
            # Convert to relative coordinates
            rel_x = x / frame.shape[1]
            rel_y = y / frame.shape[0]
            rel_w = w / frame.shape[1]
            rel_h = h / frame.shape[0]
            
            regions.append(ReframeRegion(
                start_time=timestamp,
                end_time=timestamp + 1/30,  # Assume 30fps
                x=rel_x + rel_w/2,  # Center point
                y=rel_y + rel_h/2,
                width=rel_w,
                height=rel_h,
                confidence=0.8,  # Placeholder confidence
                subject_type="face"
            ))
        
        # Detect motion (simple frame difference)
        if hasattr(self, '_prev_frame'):
            motion_regions = self._detect_motion(frame, self._prev_frame, timestamp)
            regions.extend(motion_regions)
        
        self._prev_frame = gray.copy()
        
        return regions
    
    def _detect_motion(
        self, 
        current_frame: np.ndarray, 
        prev_frame: np.ndarray, 
        timestamp: float
    ) -> List[ReframeRegion]:
        """Detect motion between frames."""
        regions = []
        
        # Calculate frame difference
        diff = cv2.absdiff(current_frame, prev_frame)
        
        # Apply threshold
        _, thresh = cv2.threshold(diff, 25, 255, cv2.THRESH_BINARY)
        
        # Find contours
        contours, _ = cv2.findContours(thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        
        for contour in contours:
            # Filter small contours
            if cv2.contourArea(contour) < 500:
                continue
            
            # Get bounding box
            x, y, w, h = cv2.boundingRect(contour)
            
            # Convert to relative coordinates
            rel_x = x / current_frame.shape[1]
            rel_y = y / current_frame.shape[0]
            rel_w = w / current_frame.shape[1]
            rel_h = h / current_frame.shape[0]
            
            regions.append(ReframeRegion(
                start_time=timestamp,
                end_time=timestamp + 1/30,
                x=rel_x + rel_w/2,
                y=rel_y + rel_h/2,
                width=rel_w,
                height=rel_h,
                confidence=0.6,
                subject_type="motion"
            ))
        
        return regions
    
    def _calculate_center_crop(
        self, 
        frame: np.ndarray, 
        target_width: int, 
        target_height: int, 
        timestamp: float
    ) -> ReframeRegion:
        """Calculate center crop region."""
        center_x = 0.5
        center_y = 0.5
        
        return ReframeRegion(
            start_time=timestamp,
            end_time=timestamp + 1/30,
            x=center_x,
            y=center_y,
            width=target_width / frame.shape[1],
            height=target_height / frame.shape[0],
            confidence=1.0,
            subject_type="center"
        )
    
    def _smooth_regions(self, regions: List[ReframeRegion], fps: float) -> List[ReframeRegion]:
        """Smooth regions for consistent reframing."""
        if not regions:
            return regions
        
        smoothed = []
        window_size = int(fps * 0.5)  # 0.5 second window
        
        for i, region in enumerate(regions):
            # Get nearby regions
            start_idx = max(0, i - window_size // 2)
            end_idx = min(len(regions), i + window_size // 2)
            
            nearby_regions = regions[start_idx:end_idx]
            
            # Calculate average position
            avg_x = sum(r.x for r in nearby_regions) / len(nearby_regions)
            avg_y = sum(r.y for r in nearby_regions) / len(nearby_regions)
            
            # Create smoothed region
            smoothed_region = ReframeRegion(
                start_time=region.start_time,
                end_time=region.end_time,
                x=avg_x,
                y=avg_y,
                width=region.width,
                height=region.height,
                confidence=region.confidence,
                subject_type=region.subject_type
            )
            
            smoothed.append(smoothed_region)
        
        return smoothed
    
    def _apply_safe_zone(
        self, 
        regions: List[ReframeRegion], 
        margin: float
    ) -> List[ReframeRegion]:
        """Apply safe zone margins to regions."""
        safe_regions = []
        
        for region in regions:
            # Ensure region stays within safe zone
            safe_x = max(margin, min(1 - margin, region.x))
            safe_y = max(margin, min(1 - margin, region.y))
            
            safe_region = ReframeRegion(
                start_time=region.start_time,
                end_time=region.end_time,
                x=safe_x,
                y=safe_y,
                width=region.width,
                height=region.height,
                confidence=region.confidence,
                subject_type=region.subject_type
            )
            
            safe_regions.append(safe_region)
        
        return safe_regions
    
    def generate_ffmpeg_filter(self, regions: List[ReframeRegion], target_aspect_ratio: str) -> str:
        """Generate FFmpeg filter for reframing."""
        # This is a simplified version - in practice, you'd generate a complex filter
        # that applies different crops at different timestamps
        
        target_ratio = self._parse_aspect_ratio(target_aspect_ratio)
        
        # For now, return a simple center crop filter
        return f"crop=iw*{target_ratio}:ih"
    
    def validate_safe_zone(self, regions: List[ReframeRegion], margin: float = 0.1) -> bool:
        """Validate that all regions are within safe zone."""
        for region in regions:
            if (region.x - region.width/2 < margin or 
                region.x + region.width/2 > 1 - margin or
                region.y - region.height/2 < margin or
                region.y + region.height/2 > 1 - margin):
                return False
        return True


# Global instance
smart_reframer = SmartReframer()


@reframe_router.post("/reframe", response_model=ReframeResult)
async def reframe_video(
    request: ReframeRequest,
    background_tasks: BackgroundTasks
) -> ReframeResult:
    """Reframe video to target aspect ratio."""
    logger.info("Starting video reframing", asset_id=request.asset_id)
    
    try:
        # TODO: Download file from S3
        # For now, use a placeholder
        temp_file = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False)
        temp_path = temp_file.name
        temp_file.close()
        
        # Reframe video
        result = await smart_reframer.reframe_video(
            video_path=temp_path,
            target_aspect_ratio=request.target_aspect_ratio,
            subject_tracking=request.subject_tracking,
            safe_zone_margin=request.safe_zone_margin
        )
        
        # Set asset ID
        result.asset_id = request.asset_id
        
        # Clean up temp file
        Path(temp_path).unlink(missing_ok=True)
        
        # Save reframe data to database
        background_tasks.add_task(save_reframe_data, request.asset_id, result)
        
        return result
        
    except Exception as e:
        logger.error("Video reframing failed", error=str(e), asset_id=request.asset_id)
        raise HTTPException(status_code=500, detail=str(e))


@reframe_router.get("/{asset_id}/regions")
async def get_reframe_regions(asset_id: str) -> List[ReframeRegion]:
    """Get reframe regions for an asset."""
    # TODO: Get from database
    return []


@reframe_router.post("/{asset_id}/validate")
async def validate_reframe(asset_id: str, margin: float = 0.1) -> Dict[str, Any]:
    """Validate reframe regions for safe zone compliance."""
    # TODO: Get regions from database
    regions = []
    
    is_valid = smart_reframer.validate_safe_zone(regions, margin)
    
    return {
        "asset_id": asset_id,
        "is_valid": is_valid,
        "margin": margin,
        "region_count": len(regions)
    }


@reframe_router.get("/aspect-ratios")
async def get_supported_aspect_ratios() -> List[Dict[str, Any]]:
    """Get supported aspect ratios."""
    return [
        {"name": "16:9", "ratio": "16:9", "description": "Widescreen"},
        {"name": "9:16", "ratio": "9:16", "description": "Portrait"},
        {"name": "1:1", "ratio": "1:1", "description": "Square"},
        {"name": "4:5", "ratio": "4:5", "description": "Instagram Portrait"},
    ]


async def save_reframe_data(asset_id: str, result: ReframeResult):
    """Save reframe data to database."""
    # TODO: Save to database
    logger.info("Saved reframe data", asset_id=asset_id, region_count=len(result.regions))
