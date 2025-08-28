import asyncio
import json
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Any
import structlog

import librosa
import numpy as np
from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel

from src.config.settings import get_settings
from src.core.logging import get_logger

logger = get_logger(__name__)
settings = get_settings()

music_router = APIRouter()


class MusicAnalysisRequest(BaseModel):
    """Request model for music analysis."""
    asset_id: str
    s3_key: str
    workspace_id: str


class MusicAnalysisResponse(BaseModel):
    """Response model for music analysis."""
    asset_id: str
    bpm: float
    key: str
    energy: float
    valence: float
    danceability: float
    beat_times: List[float]
    beat_grid: List[Dict[str, Any]]
    analysis_status: str


class MusicTrack(BaseModel):
    """Music track model."""
    id: str
    title: str
    artist: str
    bpm: float
    key: str
    energy: float
    valence: float
    danceability: float
    duration: float
    genre: Optional[str] = None
    mood: Optional[str] = None
    license_info: Dict[str, Any]
    s3_key: str


class MusicLibrary:
    """Music library management."""
    
    def __init__(self):
        self.tracks: List[MusicTrack] = []
        self._load_library()
    
    def _load_library(self):
        """Load music library from database/storage."""
        # TODO: Load from database
        pass
    
    def find_tracks_by_criteria(
        self,
        target_bpm: Optional[float] = None,
        target_key: Optional[str] = None,
        target_energy: Optional[float] = None,
        target_mood: Optional[str] = None,
        target_duration: Optional[float] = None,
        limit: int = 10
    ) -> List[MusicTrack]:
        """Find tracks matching criteria."""
        matches = []
        
        for track in self.tracks:
            score = 0
            
            # BPM matching (within 10 BPM)
            if target_bpm and abs(track.bpm - target_bpm) <= 10:
                score += 3
            
            # Key matching
            if target_key and track.key == target_key:
                score += 2
            
            # Energy matching (within 0.2)
            if target_energy and abs(track.energy - target_energy) <= 0.2:
                score += 2
            
            # Mood matching
            if target_mood and track.mood == target_mood:
                score += 1
            
            # Duration matching (within 10 seconds)
            if target_duration and abs(track.duration - target_duration) <= 10:
                score += 1
            
            if score > 0:
                matches.append((track, score))
        
        # Sort by score and return top matches
        matches.sort(key=lambda x: x[1], reverse=True)
        return [track for track, score in matches[:limit]]


class MusicAnalyzer:
    """Music analysis using librosa."""
    
    def __init__(self):
        self.logger = get_logger(__name__)
    
    async def analyze_music(self, audio_path: str) -> Dict[str, Any]:
        """Analyze music file for BPM, key, and beat information."""
        try:
            # Load audio file
            y, sr = librosa.load(audio_path, sr=None)
            
            # Extract tempo and beat frames
            tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
            
            # Convert beat frames to times
            beat_times = librosa.frames_to_time(beat_frames, sr=sr)
            
            # Extract key
            chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
            key = self._detect_key(chroma)
            
            # Extract energy
            energy = np.mean(librosa.feature.rms(y=y))
            
            # Extract spectral features for mood analysis
            spectral_centroids = librosa.feature.spectral_centroid(y=y, sr=sr)[0]
            spectral_rolloff = librosa.feature.spectral_rolloff(y=y, sr=sr)[0]
            
            # Calculate valence (brightness)
            valence = np.mean(spectral_centroids) / (sr / 2)
            
            # Calculate danceability
            danceability = self._calculate_danceability(y, sr, tempo)
            
            # Generate beat grid
            beat_grid = self._generate_beat_grid(beat_times, tempo)
            
            return {
                "bpm": float(tempo),
                "key": key,
                "energy": float(energy),
                "valence": float(valence),
                "danceability": float(danceability),
                "beat_times": beat_times.tolist(),
                "beat_grid": beat_grid,
                "duration": float(len(y) / sr),
            }
            
        except Exception as e:
            self.logger.error("Music analysis failed", error=str(e), audio_path=audio_path)
            raise HTTPException(status_code=500, detail=f"Music analysis failed: {str(e)}")
    
    def _detect_key(self, chroma: np.ndarray) -> str:
        """Detect musical key from chromagram."""
        # Simple key detection based on chroma peaks
        chroma_mean = np.mean(chroma, axis=1)
        key_idx = np.argmax(chroma_mean)
        
        keys = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
        return keys[key_idx]
    
    def _calculate_danceability(self, y: np.ndarray, sr: int, tempo: float) -> float:
        """Calculate danceability score."""
        # Extract rhythm features
        onset_env = librosa.onset.onset_strength(y=y, sr=sr)
        
        # Calculate rhythm strength
        rhythm_strength = np.mean(onset_env)
        
        # Normalize by tempo (higher tempo = higher danceability)
        tempo_factor = min(tempo / 120.0, 2.0)
        
        # Combine factors
        danceability = (rhythm_strength * tempo_factor) / 10.0
        return min(danceability, 1.0)
    
    def _generate_beat_grid(self, beat_times: np.ndarray, tempo: float) -> List[Dict[str, Any]]:
        """Generate beat grid with strength indicators."""
        beat_grid = []
        
        for i, beat_time in enumerate(beat_times):
            # Determine beat strength (every 4th beat is stronger)
            beat_strength = "strong" if i % 4 == 0 else "medium" if i % 2 == 0 else "weak"
            
            beat_grid.append({
                "time": float(beat_time),
                "strength": beat_strength,
                "beat_number": i + 1,
            })
        
        return beat_grid


# Global instances
music_library = MusicLibrary()
music_analyzer = MusicAnalyzer()


@music_router.post("/analyze", response_model=MusicAnalysisResponse)
async def analyze_music(
    request: MusicAnalysisRequest,
    background_tasks: BackgroundTasks
) -> MusicAnalysisResponse:
    """Analyze music file for BPM, key, and beat information."""
    logger.info("Starting music analysis", asset_id=request.asset_id)
    
    try:
        # TODO: Download file from S3
        # For now, use a placeholder
        temp_file = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
        temp_path = temp_file.name
        temp_file.close()
        
        # Analyze music
        analysis_result = await music_analyzer.analyze_music(temp_path)
        
        # Clean up temp file
        Path(temp_path).unlink(missing_ok=True)
        
        # Update database with analysis results
        background_tasks.add_task(update_asset_analysis, request.asset_id, analysis_result)
        
        return MusicAnalysisResponse(
            asset_id=request.asset_id,
            **analysis_result,
            analysis_status="completed"
        )
        
    except Exception as e:
        logger.error("Music analysis failed", error=str(e), asset_id=request.asset_id)
        raise HTTPException(status_code=500, detail=str(e))


@music_router.get("/library/search")
async def search_music_library(
    bpm: Optional[float] = None,
    key: Optional[str] = None,
    energy: Optional[float] = None,
    mood: Optional[str] = None,
    duration: Optional[float] = None,
    limit: int = 10
) -> List[MusicTrack]:
    """Search music library for tracks matching criteria."""
    tracks = music_library.find_tracks_by_criteria(
        target_bpm=bpm,
        target_key=key,
        target_energy=energy,
        target_mood=mood,
        target_duration=duration,
        limit=limit
    )
    
    return tracks


@music_router.post("/auto-pick")
async def auto_pick_music(
    asset_id: str,
    target_duration: float,
    target_mood: Optional[str] = None
) -> MusicTrack:
    """Automatically pick music based on asset analysis and target duration."""
    # TODO: Get asset analysis results
    # For now, use default values
    asset_bpm = 120.0
    asset_key = "C"
    asset_energy = 0.5
    
    # Find matching tracks
    tracks = music_library.find_tracks_by_criteria(
        target_bpm=asset_bpm,
        target_key=asset_key,
        target_energy=asset_energy,
        target_mood=target_mood,
        target_duration=target_duration,
        limit=5
    )
    
    if not tracks:
        raise HTTPException(status_code=404, detail="No suitable music tracks found")
    
    # Return the best match
    return tracks[0]


async def update_asset_analysis(asset_id: str, analysis_result: Dict[str, Any]):
    """Update asset with music analysis results."""
    # TODO: Update database
    logger.info("Updated asset analysis", asset_id=asset_id, analysis_result=analysis_result)
