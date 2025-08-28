import asyncio
import json
from typing import Dict, List, Optional, Any, Tuple
import structlog

import numpy as np
from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel

from src.config.settings import get_settings
from src.core.logging import get_logger

logger = get_logger(__name__)
settings = get_settings()

edit_router = APIRouter()


class EditPlanRequest(BaseModel):
    """Request model for edit plan generation."""
    project_id: str
    asset_id: str
    target_duration: float
    target_aspect_ratio: str = "16:9"
    target_platform: Optional[str] = None
    music_preference: Optional[str] = None
    style_preference: Optional[str] = None


class Segment(BaseModel):
    """Video segment model."""
    start_time: float
    end_time: float
    duration: float
    score: float
    type: str  # "hook", "build", "payoff", "cta"
    description: str
    metadata: Dict[str, Any]


class Cut(BaseModel):
    """Video cut model."""
    segment_id: str
    start_time: float
    end_time: float
    duration: float
    transition: str
    transition_duration: float = 0.5


class EditPlan(BaseModel):
    """Edit plan model."""
    project_id: str
    total_duration: float
    target_duration: float
    segments: List[Segment]
    cuts: List[Cut]
    music_track_id: Optional[str] = None
    pacing_curve: List[Dict[str, Any]]
    beat_alignment: List[Dict[str, Any]]


class EditPlanResponse(BaseModel):
    """Response model for edit plan generation."""
    edit_plan: EditPlan
    status: str
    message: str


class EditPlanner:
    """Edit planning and beat-snapped cuts."""
    
    def __init__(self):
        self.logger = get_logger(__name__)
    
    async def generate_edit_plan(
        self,
        project_id: str,
        asset_id: str,
        target_duration: float,
        target_aspect_ratio: str = "16:9",
        target_platform: Optional[str] = None,
        music_preference: Optional[str] = None,
        style_preference: Optional[str] = None
    ) -> EditPlan:
        """Generate an edit plan for the video."""
        try:
            # TODO: Get asset analysis results from database
            # For now, use mock data
            asset_analysis = await self._get_asset_analysis(asset_id)
            
            # Score segments
            scored_segments = await self._score_segments(asset_analysis)
            
            # Select segments for target duration
            selected_segments = self._select_segments(scored_segments, target_duration)
            
            # Generate pacing curve
            pacing_curve = self._generate_pacing_curve(selected_segments, target_duration)
            
            # Create cuts with beat alignment
            cuts = await self._create_beat_snapped_cuts(selected_segments, target_duration)
            
            # Auto-pick music if requested
            music_track_id = None
            if music_preference:
                music_track_id = await self._auto_pick_music(selected_segments, target_duration)
            
            return EditPlan(
                project_id=project_id,
                total_duration=asset_analysis.get("duration", 0),
                target_duration=target_duration,
                segments=selected_segments,
                cuts=cuts,
                music_track_id=music_track_id,
                pacing_curve=pacing_curve,
                beat_alignment=self._generate_beat_alignment(cuts)
            )
            
        except Exception as e:
            self.logger.error("Edit plan generation failed", error=str(e), project_id=project_id)
            raise HTTPException(status_code=500, detail=f"Edit plan generation failed: {str(e)}")
    
    async def _get_asset_analysis(self, asset_id: str) -> Dict[str, Any]:
        """Get asset analysis results."""
        # TODO: Query database for asset analysis
        # Mock data for now
        return {
            "duration": 3600,  # 1 hour
            "shots": [
                {"start_time": 0, "end_time": 5, "score": 0.8, "type": "hook"},
                {"start_time": 5, "end_time": 15, "score": 0.6, "type": "build"},
                {"start_time": 15, "end_time": 25, "score": 0.9, "type": "payoff"},
                {"start_time": 25, "end_time": 30, "score": 0.7, "type": "cta"},
            ],
            "beats": [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0],
            "bpm": 120,
            "key": "C",
            "energy": 0.7,
        }
    
    async def _score_segments(self, asset_analysis: Dict[str, Any]) -> List[Segment]:
        """Score video segments based on various factors."""
        segments = []
        
        for shot in asset_analysis.get("shots", []):
            # Calculate segment score based on multiple factors
            base_score = shot.get("score", 0.5)
            
            # Adjust score based on segment type
            type_multiplier = {
                "hook": 1.2,  # Hooks are important
                "build": 1.0,  # Standard
                "payoff": 1.3,  # Payoffs are very important
                "cta": 1.1,   # CTAs are important
            }.get(shot.get("type", "build"), 1.0)
            
            # Adjust score based on duration (prefer 3-10 second segments)
            duration = shot["end_time"] - shot["start_time"]
            duration_score = 1.0
            if 3 <= duration <= 10:
                duration_score = 1.2
            elif duration < 2 or duration > 15:
                duration_score = 0.7
            
            # Final score
            final_score = base_score * type_multiplier * duration_score
            
            segments.append(Segment(
                start_time=shot["start_time"],
                end_time=shot["end_time"],
                duration=duration,
                score=final_score,
                type=shot.get("type", "build"),
                description=f"{shot.get('type', 'build').title()} segment",
                metadata=shot
            ))
        
        # Sort by score
        segments.sort(key=lambda x: x.score, reverse=True)
        return segments
    
    def _select_segments(self, scored_segments: List[Segment], target_duration: float) -> List[Segment]:
        """Select segments to fill target duration."""
        selected = []
        current_duration = 0.0
        
        for segment in scored_segments:
            if current_duration + segment.duration <= target_duration:
                selected.append(segment)
                current_duration += segment.duration
            else:
                # Try to trim segment to fit
                remaining_time = target_duration - current_duration
                if remaining_time >= 2.0:  # Minimum segment duration
                    trimmed_segment = Segment(
                        start_time=segment.start_time,
                        end_time=segment.start_time + remaining_time,
                        duration=remaining_time,
                        score=segment.score,
                        type=segment.type,
                        description=f"Trimmed {segment.description}",
                        metadata=segment.metadata
                    )
                    selected.append(trimmed_segment)
                break
        
        return selected
    
    def _generate_pacing_curve(self, segments: List[Segment], target_duration: float) -> List[Dict[str, Any]]:
        """Generate pacing curve for the edit."""
        curve = []
        current_time = 0.0
        
        for i, segment in enumerate(segments):
            # Calculate intensity based on segment type and position
            base_intensity = {
                "hook": 0.8,
                "build": 0.6 + (i / len(segments)) * 0.3,  # Gradually increase
                "payoff": 1.0,
                "cta": 0.9,
            }.get(segment.type, 0.7)
            
            # Add some variation
            intensity = base_intensity + np.random.normal(0, 0.1)
            intensity = max(0.1, min(1.0, intensity))
            
            curve.append({
                "time": current_time,
                "intensity": intensity,
                "segment_type": segment.type,
                "segment_score": segment.score,
            })
            
            current_time += segment.duration
        
        return curve
    
    async def _create_beat_snapped_cuts(self, segments: List[Segment], target_duration: float) -> List[Cut]:
        """Create cuts that snap to musical beats."""
        cuts = []
        current_time = 0.0
        
        # TODO: Get music beat grid
        beat_grid = [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0]
        
        for segment in segments:
            # Find nearest beat for start time
            start_beat = self._find_nearest_beat(current_time, beat_grid)
            
            # Find nearest beat for end time
            end_beat = self._find_nearest_beat(current_time + segment.duration, beat_grid)
            
            # Choose transition type based on segment type
            transition = self._choose_transition(segment.type)
            
            cuts.append(Cut(
                segment_id=f"segment_{len(cuts)}",
                start_time=start_beat,
                end_time=end_beat,
                duration=end_beat - start_beat,
                transition=transition,
                transition_duration=0.5
            ))
            
            current_time += segment.duration
        
        return cuts
    
    def _find_nearest_beat(self, time: float, beat_grid: List[float]) -> float:
        """Find the nearest beat time."""
        if not beat_grid:
            return time
        
        # Find the beat cycle
        beat_interval = beat_grid[1] - beat_grid[0] if len(beat_grid) > 1 else 0.5
        
        # Calculate which beat cycle we're in
        beat_cycle = int(time / beat_interval)
        beat_position = time % beat_interval
        
        # Snap to nearest beat
        if beat_position < beat_interval / 2:
            return beat_cycle * beat_interval
        else:
            return (beat_cycle + 1) * beat_interval
    
    def _choose_transition(self, segment_type: str) -> str:
        """Choose transition type based on segment type."""
        transitions = {
            "hook": "fade_in",
            "build": "crossfade",
            "payoff": "crossfade",
            "cta": "fade_out",
        }
        return transitions.get(segment_type, "crossfade")
    
    def _generate_beat_alignment(self, cuts: List[Cut]) -> List[Dict[str, Any]]:
        """Generate beat alignment information."""
        alignment = []
        
        for cut in cuts:
            alignment.append({
                "cut_id": cut.segment_id,
                "start_beat": cut.start_time,
                "end_beat": cut.end_time,
                "beat_count": int((cut.end_time - cut.start_time) * 2),  # Assuming 120 BPM
                "alignment_score": 1.0,  # Perfect alignment for now
            })
        
        return alignment
    
    async def _auto_pick_music(self, segments: List[Segment], target_duration: float) -> Optional[str]:
        """Auto-pick music track."""
        # TODO: Implement music auto-pick logic
        return None


# Global instance
edit_planner = EditPlanner()


@edit_router.post("/generate-plan", response_model=EditPlanResponse)
async def generate_edit_plan(
    request: EditPlanRequest,
    background_tasks: BackgroundTasks
) -> EditPlanResponse:
    """Generate an edit plan for the video."""
    logger.info("Generating edit plan", project_id=request.project_id)
    
    try:
        edit_plan = await edit_planner.generate_edit_plan(
            project_id=request.project_id,
            asset_id=request.asset_id,
            target_duration=request.target_duration,
            target_aspect_ratio=request.target_aspect_ratio,
            target_platform=request.target_platform,
            music_preference=request.music_preference,
            style_preference=request.style_preference
        )
        
        # Save edit plan to database
        background_tasks.add_task(save_edit_plan, edit_plan)
        
        return EditPlanResponse(
            edit_plan=edit_plan,
            status="completed",
            message="Edit plan generated successfully"
        )
        
    except Exception as e:
        logger.error("Edit plan generation failed", error=str(e), project_id=request.project_id)
        raise HTTPException(status_code=500, detail=str(e))


@edit_router.get("/plan/{project_id}")
async def get_edit_plan(project_id: str) -> EditPlan:
    """Get edit plan for a project."""
    # TODO: Retrieve from database
    raise HTTPException(status_code=404, detail="Edit plan not found")


@edit_router.put("/plan/{project_id}")
async def update_edit_plan(project_id: str, edit_plan: EditPlan) -> EditPlan:
    """Update edit plan for a project."""
    # TODO: Update in database
    return edit_plan


async def save_edit_plan(edit_plan: EditPlan):
    """Save edit plan to database."""
    # TODO: Save to database
    logger.info("Saved edit plan", project_id=edit_plan.project_id)
