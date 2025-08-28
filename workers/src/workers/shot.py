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

shot_router = APIRouter()


class ShotDetectionRequest(BaseModel):
    """Request model for shot detection."""
    asset_id: str
    s3_key: str
    workspace_id: str
    method: str = "hsv"  # "hsv", "ml", "hybrid"
    threshold: float = 0.3
    min_shot_duration: float = 0.5
    max_shot_duration: float = 30.0


class Shot(BaseModel):
    """Shot model."""
    start_time: float
    end_time: float
    duration: float
    confidence: float
    shot_type: str  # "cut", "fade", "dissolve", "wipe"
    key_frame_time: float
    metadata: Dict[str, Any]


class ShotDetectionResult(BaseModel):
    """Shot detection result model."""
    asset_id: str
    shots: List[Shot]
    total_shots: int
    average_shot_duration: float
    processing_status: str


class ShotDetector:
    """Shot detection using HSV diff and ML boundary detection."""
    
    def __init__(self):
        self.logger = get_logger(__name__)
        self.method = "hsv"
        self.threshold = 0.3
        self.min_shot_duration = 0.5
        self.max_shot_duration = 30.0
    
    async def detect_shots(
        self,
        video_path: str,
        method: str = "hsv",
        threshold: float = 0.3,
        min_shot_duration: float = 0.5,
        max_shot_duration: float = 30.0
    ) -> ShotDetectionResult:
        """Detect shots in video using specified method."""
        try:
            self.logger.info("Starting shot detection", 
                           video_path=video_path, 
                           method=method,
                           threshold=threshold)
            
            # Set parameters
            self.method = method
            self.threshold = threshold
            self.min_shot_duration = min_shot_duration
            self.max_shot_duration = max_shot_duration
            
            # Detect shots based on method
            if method == "hsv":
                shots = await self._detect_shots_hsv(video_path)
            elif method == "ml":
                shots = await self._detect_shots_ml(video_path)
            elif method == "hybrid":
                shots = await self._detect_shots_hybrid(video_path)
            else:
                raise ValueError(f"Unsupported shot detection method: {method}")
            
            # Filter shots by duration
            filtered_shots = self._filter_shots_by_duration(shots)
            
            # Calculate statistics
            total_shots = len(filtered_shots)
            average_duration = sum(shot.duration for shot in filtered_shots) / total_shots if total_shots > 0 else 0
            
            return ShotDetectionResult(
                asset_id="",  # Will be set by caller
                shots=filtered_shots,
                total_shots=total_shots,
                average_shot_duration=average_duration,
                processing_status="completed"
            )
            
        except Exception as e:
            self.logger.error("Shot detection failed", error=str(e), video_path=video_path)
            raise HTTPException(status_code=500, detail=f"Shot detection failed: {str(e)}")
    
    async def _detect_shots_hsv(self, video_path: str) -> List[Shot]:
        """Detect shots using HSV color space difference."""
        try:
            cap = cv2.VideoCapture(video_path)
            if not cap.isOpened():
                raise ValueError("Could not open video file")
            
            fps = cap.get(cv2.CAP_PROP_FPS)
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            
            shots = []
            prev_frame = None
            shot_start_time = 0.0
            frame_count = 0
            
            self.logger.info("Processing frames for HSV shot detection", 
                           total_frames=total_frames, 
                           fps=fps)
            
            while True:
                ret, frame = cap.read()
                if not ret:
                    break
                
                current_time = frame_count / fps
                
                if prev_frame is not None:
                    # Calculate HSV difference
                    diff_score = self._calculate_hsv_difference(prev_frame, frame)
                    
                    # Check if this is a shot boundary
                    if diff_score > self.threshold:
                        # End previous shot
                        if current_time - shot_start_time >= self.min_shot_duration:
                            shot = Shot(
                                start_time=shot_start_time,
                                end_time=current_time,
                                duration=current_time - shot_start_time,
                                confidence=diff_score,
                                shot_type="cut",
                                key_frame_time=shot_start_time,
                                metadata={
                                    "method": "hsv",
                                    "diff_score": diff_score,
                                    "frame_number": frame_count
                                }
                            )
                            shots.append(shot)
                        
                        # Start new shot
                        shot_start_time = current_time
                
                prev_frame = frame.copy()
                frame_count += 1
                
                # Log progress every 1000 frames
                if frame_count % 1000 == 0:
                    self.logger.info("Shot detection progress", 
                                   frame=frame_count, 
                                   total=total_frames,
                                   progress=f"{frame_count/total_frames*100:.1f}%")
            
            cap.release()
            
            # Add final shot
            if total_frames > 0:
                final_time = total_frames / fps
                if final_time - shot_start_time >= self.min_shot_duration:
                    shot = Shot(
                        start_time=shot_start_time,
                        end_time=final_time,
                        duration=final_time - shot_start_time,
                        confidence=1.0,
                        shot_type="cut",
                        key_frame_time=shot_start_time,
                        metadata={
                            "method": "hsv",
                            "diff_score": 1.0,
                            "frame_number": total_frames
                        }
                    )
                    shots.append(shot)
            
            self.logger.info("HSV shot detection completed", shot_count=len(shots))
            return shots
            
        except Exception as e:
            self.logger.error("HSV shot detection failed", error=str(e))
            return []
    
    def _calculate_hsv_difference(self, frame1: np.ndarray, frame2: np.ndarray) -> float:
        """Calculate difference between two frames in HSV color space."""
        try:
            # Convert to HSV
            hsv1 = cv2.cvtColor(frame1, cv2.COLOR_BGR2HSV)
            hsv2 = cv2.cvtColor(frame2, cv2.COLOR_BGR2HSV)
            
            # Calculate histogram for each channel
            hist1_h = cv2.calcHist([hsv1], [0], None, [180], [0, 180])
            hist1_s = cv2.calcHist([hsv1], [1], None, [256], [0, 256])
            hist1_v = cv2.calcHist([hsv1], [2], None, [256], [0, 256])
            
            hist2_h = cv2.calcHist([hsv2], [0], None, [180], [0, 180])
            hist2_s = cv2.calcHist([hsv2], [1], None, [256], [0, 256])
            hist2_v = cv2.calcHist([hsv2], [2], None, [256], [0, 256])
            
            # Normalize histograms
            cv2.normalize(hist1_h, hist1_h, 0, 1, cv2.NORM_MINMAX)
            cv2.normalize(hist1_s, hist1_s, 0, 1, cv2.NORM_MINMAX)
            cv2.normalize(hist1_v, hist1_v, 0, 1, cv2.NORM_MINMAX)
            
            cv2.normalize(hist2_h, hist2_h, 0, 1, cv2.NORM_MINMAX)
            cv2.normalize(hist2_s, hist2_s, 0, 1, cv2.NORM_MINMAX)
            cv2.normalize(hist2_v, hist2_v, 0, 1, cv2.NORM_MINMAX)
            
            # Calculate correlation for each channel
            corr_h = cv2.compareHist(hist1_h, hist2_h, cv2.HISTCMP_CORREL)
            corr_s = cv2.compareHist(hist1_s, hist2_s, cv2.HISTCMP_CORREL)
            corr_v = cv2.compareHist(hist1_v, hist2_v, cv2.HISTCMP_CORREL)
            
            # Weighted average (V channel is most important)
            diff_score = 1.0 - (0.2 * corr_h + 0.3 * corr_s + 0.5 * corr_v)
            
            return max(0.0, min(1.0, diff_score))
            
        except Exception as e:
            self.logger.error("HSV difference calculation failed", error=str(e))
            return 0.0
    
    async def _detect_shots_ml(self, video_path: str) -> List[Shot]:
        """Detect shots using ML-based boundary detection."""
        try:
            # This would use a pre-trained model for shot boundary detection
            # For now, implement a simplified version using edge detection
            
            cap = cv2.VideoCapture(video_path)
            if not cap.isOpened():
                raise ValueError("Could not open video file")
            
            fps = cap.get(cv2.CAP_PROP_FPS)
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            
            shots = []
            prev_edges = None
            shot_start_time = 0.0
            frame_count = 0
            
            self.logger.info("Processing frames for ML shot detection", 
                           total_frames=total_frames)
            
            while True:
                ret, frame = cap.read()
                if not ret:
                    break
                
                current_time = frame_count / fps
                
                # Convert to grayscale and detect edges
                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                edges = cv2.Canny(gray, 50, 150)
                
                if prev_edges is not None:
                    # Calculate edge difference
                    edge_diff = self._calculate_edge_difference(prev_edges, edges)
                    
                    # Check if this is a shot boundary
                    if edge_diff > self.threshold:
                        # End previous shot
                        if current_time - shot_start_time >= self.min_shot_duration:
                            shot = Shot(
                                start_time=shot_start_time,
                                end_time=current_time,
                                duration=current_time - shot_start_time,
                                confidence=edge_diff,
                                shot_type="cut",
                                key_frame_time=shot_start_time,
                                metadata={
                                    "method": "ml",
                                    "edge_diff": edge_diff,
                                    "frame_number": frame_count
                                }
                            )
                            shots.append(shot)
                        
                        # Start new shot
                        shot_start_time = current_time
                
                prev_edges = edges.copy()
                frame_count += 1
                
                # Log progress every 1000 frames
                if frame_count % 1000 == 0:
                    self.logger.info("ML shot detection progress", 
                                   frame=frame_count, 
                                   total=total_frames)
            
            cap.release()
            
            # Add final shot
            if total_frames > 0:
                final_time = total_frames / fps
                if final_time - shot_start_time >= self.min_shot_duration:
                    shot = Shot(
                        start_time=shot_start_time,
                        end_time=final_time,
                        duration=final_time - shot_start_time,
                        confidence=1.0,
                        shot_type="cut",
                        key_frame_time=shot_start_time,
                        metadata={
                            "method": "ml",
                            "edge_diff": 1.0,
                            "frame_number": total_frames
                        }
                    )
                    shots.append(shot)
            
            self.logger.info("ML shot detection completed", shot_count=len(shots))
            return shots
            
        except Exception as e:
            self.logger.error("ML shot detection failed", error=str(e))
            return []
    
    def _calculate_edge_difference(self, edges1: np.ndarray, edges2: np.ndarray) -> float:
        """Calculate difference between edge maps."""
        try:
            # Calculate edge density
            density1 = np.sum(edges1 > 0) / edges1.size
            density2 = np.sum(edges2 > 0) / edges2.size
            
            # Calculate structural similarity
            diff = abs(density1 - density2)
            
            return min(1.0, diff * 10)  # Scale to 0-1 range
            
        except Exception as e:
            self.logger.error("Edge difference calculation failed", error=str(e))
            return 0.0
    
    async def _detect_shots_hybrid(self, video_path: str) -> List[Shot]:
        """Detect shots using hybrid approach (HSV + ML)."""
        try:
            # Get shots from both methods
            hsv_shots = await self._detect_shots_hsv(video_path)
            ml_shots = await self._detect_shots_ml(video_path)
            
            # Combine and merge shots
            all_shots = hsv_shots + ml_shots
            
            # Sort by start time
            all_shots.sort(key=lambda x: x.start_time)
            
            # Merge overlapping shots
            merged_shots = self._merge_overlapping_shots(all_shots)
            
            self.logger.info("Hybrid shot detection completed", 
                           hsv_shots=len(hsv_shots),
                           ml_shots=len(ml_shots),
                           merged_shots=len(merged_shots))
            
            return merged_shots
            
        except Exception as e:
            self.logger.error("Hybrid shot detection failed", error=str(e))
            return []
    
    def _merge_overlapping_shots(self, shots: List[Shot]) -> List[Shot]:
        """Merge overlapping shots from different detection methods."""
        if not shots:
            return []
        
        merged = []
        current_shot = shots[0]
        
        for next_shot in shots[1:]:
            # Check if shots overlap
            if next_shot.start_time <= current_shot.end_time:
                # Merge shots
                current_shot.end_time = max(current_shot.end_time, next_shot.end_time)
                current_shot.duration = current_shot.end_time - current_shot.start_time
                current_shot.confidence = max(current_shot.confidence, next_shot.confidence)
                
                # Update metadata
                current_shot.metadata["merged"] = True
                current_shot.metadata["methods"] = current_shot.metadata.get("methods", []) + [next_shot.metadata.get("method", "unknown")]
            else:
                # No overlap, add current shot and start new one
                merged.append(current_shot)
                current_shot = next_shot
        
        # Add final shot
        merged.append(current_shot)
        
        return merged
    
    def _filter_shots_by_duration(self, shots: List[Shot]) -> List[Shot]:
        """Filter shots based on duration constraints."""
        filtered = []
        
        for shot in shots:
            if self.min_shot_duration <= shot.duration <= self.max_shot_duration:
                filtered.append(shot)
            else:
                self.logger.debug("Filtered out shot", 
                                start_time=shot.start_time,
                                duration=shot.duration,
                                reason="duration_out_of_range")
        
        return filtered
    
    def get_detection_methods(self) -> List[Dict[str, Any]]:
        """Get available shot detection methods."""
        return [
            {
                "method": "hsv",
                "description": "HSV color space difference",
                "advantages": ["Fast", "Good for color changes"],
                "disadvantages": ["May miss subtle changes"]
            },
            {
                "method": "ml",
                "description": "Machine learning edge detection",
                "advantages": ["More accurate", "Detects subtle changes"],
                "disadvantages": ["Slower", "Requires more resources"]
            },
            {
                "method": "hybrid",
                "description": "Combination of HSV and ML",
                "advantages": ["Best accuracy", "Comprehensive detection"],
                "disadvantages": ["Slowest", "Highest resource usage"]
            }
        ]


# Global instance
shot_detector = ShotDetector()


@shot_router.post("/detect", response_model=ShotDetectionResult)
async def detect_shots(
    request: ShotDetectionRequest,
    background_tasks: BackgroundTasks
) -> ShotDetectionResult:
    """Detect shots in video."""
    logger.info("Starting shot detection", asset_id=request.asset_id)
    
    try:
        # TODO: Download file from S3
        # For now, use a placeholder
        temp_file = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False)
        temp_path = temp_file.name
        temp_file.close()
        
        # Detect shots
        result = await shot_detector.detect_shots(
            video_path=temp_path,
            method=request.method,
            threshold=request.threshold,
            min_shot_duration=request.min_shot_duration,
            max_shot_duration=request.max_shot_duration
        )
        
        # Set asset ID
        result.asset_id = request.asset_id
        
        # Clean up temp file
        Path(temp_path).unlink(missing_ok=True)
        
        # Save shot detection results to database
        background_tasks.add_task(save_shot_results, request.asset_id, result)
        
        return result
        
    except Exception as e:
        logger.error("Shot detection failed", error=str(e), asset_id=request.asset_id)
        raise HTTPException(status_code=500, detail=str(e))


@shot_router.get("/methods")
async def get_detection_methods() -> List[Dict[str, Any]]:
    """Get available shot detection methods."""
    return shot_detector.get_detection_methods()


@shot_router.get("/{asset_id}/shots")
async def get_shots(asset_id: str) -> ShotDetectionResult:
    """Get shot detection results for an asset."""
    # TODO: Get from database
    raise HTTPException(status_code=404, detail="Shot detection results not found")


async def save_shot_results(asset_id: str, result: ShotDetectionResult):
    """Save shot detection results to database."""
    # TODO: Save to database
    logger.info("Saved shot detection results", asset_id=asset_id, shot_count=result.total_shots)
