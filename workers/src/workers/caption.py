import asyncio
import json
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple
import structlog

import whisper
import numpy as np
from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel

from src.config.settings import get_settings
from src.core.logging import get_logger

logger = get_logger(__name__)
settings = get_settings()

caption_router = APIRouter()


class CaptionRequest(BaseModel):
    """Request model for caption generation."""
    asset_id: str
    s3_key: str
    workspace_id: str
    language: str = "en"
    style: Optional[str] = None
    include_timestamps: bool = True
    profanity_filter: bool = True


class CaptionSegment(BaseModel):
    """Caption segment model."""
    start_time: float
    end_time: float
    text: str
    confidence: float
    speaker_id: Optional[str] = None
    language: str = "en"


class CaptionStyle(BaseModel):
    """Caption style model."""
    name: str
    font_family: str = "Arial"
    font_size: int = 24
    font_color: str = "#FFFFFF"
    background_color: str = "#000000"
    background_opacity: float = 0.7
    position: str = "bottom"  # top, bottom, middle
    alignment: str = "center"  # left, center, right
    animation: str = "fade"  # fade, slide, typewriter
    max_chars_per_line: int = 42
    max_lines: int = 2


class CaptionResponse(BaseModel):
    """Response model for caption generation."""
    asset_id: str
    segments: List[CaptionSegment]
    style: CaptionStyle
    total_duration: float
    word_count: int
    language: str
    processing_status: str


class CaptionGenerator:
    """Caption generation using Whisper and custom processing."""
    
    def __init__(self):
        self.logger = get_logger(__name__)
        self.whisper_model = None
        self._load_models()
    
    def _load_models(self):
        """Load Whisper model."""
        try:
            model_name = settings.whisper_model
            device = settings.whisper_device
            self.whisper_model = whisper.load_model(model_name, device=device)
            self.logger.info("Whisper model loaded", model=model_name, device=device)
        except Exception as e:
            self.logger.error("Failed to load Whisper model", error=str(e))
            raise
    
    async def generate_captions(
        self,
        audio_path: str,
        language: str = "en",
        style: Optional[CaptionStyle] = None,
        profanity_filter: bool = True
    ) -> CaptionResponse:
        """Generate captions from audio file."""
        try:
            # Load audio file
            self.logger.info("Loading audio file", path=audio_path)
            
            # Transcribe with Whisper
            transcription = await self._transcribe_audio(audio_path, language)
            
            # Process segments
            segments = await self._process_segments(transcription, profanity_filter)
            
            # Apply style
            if style is None:
                style = self._get_default_style()
            
            # Calculate statistics
            total_duration = segments[-1].end_time if segments else 0
            word_count = sum(len(seg.text.split()) for seg in segments)
            
            return CaptionResponse(
                asset_id="",  # Will be set by caller
                segments=segments,
                style=style,
                total_duration=total_duration,
                word_count=word_count,
                language=language,
                processing_status="completed"
            )
            
        except Exception as e:
            self.logger.error("Caption generation failed", error=str(e), audio_path=audio_path)
            raise HTTPException(status_code=500, detail=f"Caption generation failed: {str(e)}")
    
    async def _transcribe_audio(self, audio_path: str, language: str) -> Dict[str, Any]:
        """Transcribe audio using Whisper."""
        try:
            # Configure Whisper options
            options = {
                "language": language,
                "task": "transcribe",
                "verbose": False,
                "fp16": False,  # Use float32 for better compatibility
            }
            
            # Run transcription
            result = self.whisper_model.transcribe(audio_path, **options)
            
            self.logger.info("Transcription completed", 
                           duration=result.get("duration", 0),
                           language=result.get("language", "unknown"))
            
            return result
            
        except Exception as e:
            self.logger.error("Transcription failed", error=str(e))
            raise
    
    async def _process_segments(
        self,
        transcription: Dict[str, Any],
        profanity_filter: bool = True
    ) -> List[CaptionSegment]:
        """Process transcription segments into caption segments."""
        segments = []
        
        for segment in transcription.get("segments", []):
            # Extract segment data
            start_time = segment.get("start", 0)
            end_time = segment.get("end", 0)
            text = segment.get("text", "").strip()
            confidence = segment.get("avg_logprob", 0)
            
            # Apply profanity filter if enabled
            if profanity_filter:
                text = self._filter_profanity(text)
            
            # Skip empty segments
            if not text:
                continue
            
            # Create caption segment
            caption_segment = CaptionSegment(
                start_time=start_time,
                end_time=end_time,
                text=text,
                confidence=confidence,
                language=transcription.get("language", "en")
            )
            
            segments.append(caption_segment)
        
        return segments
    
    def _filter_profanity(self, text: str) -> str:
        """Filter profanity from text."""
        # Simple profanity filter - replace with asterisks
        profanity_words = [
            "fuck", "shit", "bitch", "ass", "damn", "hell",
            "fucking", "shitting", "bitching", "asshole", "damnit"
        ]
        
        words = text.split()
        filtered_words = []
        
        for word in words:
            # Check if word contains profanity
            is_profane = any(profanity in word.lower() for profanity in profanity_words)
            
            if is_profane:
                # Replace with asterisks
                filtered_words.append("*" * len(word))
            else:
                filtered_words.append(word)
        
        return " ".join(filtered_words)
    
    def _get_default_style(self) -> CaptionStyle:
        """Get default caption style."""
        return CaptionStyle(
            name="default",
            font_family="Arial",
            font_size=24,
            font_color="#FFFFFF",
            background_color="#000000",
            background_opacity=0.7,
            position="bottom",
            alignment="center",
            animation="fade",
            max_chars_per_line=42,
            max_lines=2
        )
    
    def format_srt(self, segments: List[CaptionSegment]) -> str:
        """Format segments as SRT subtitle file."""
        srt_content = []
        
        for i, segment in enumerate(segments, 1):
            # Format timestamps
            start_time = self._format_timestamp(segment.start_time)
            end_time = self._format_timestamp(segment.end_time)
            
            # Format text (split into lines if needed)
            text_lines = self._split_text_into_lines(segment.text, 42)
            text = "\n".join(text_lines)
            
            # Create SRT entry
            srt_entry = f"{i}\n{start_time} --> {end_time}\n{text}\n"
            srt_content.append(srt_entry)
        
        return "\n".join(srt_content)
    
    def format_vtt(self, segments: List[CaptionSegment]) -> str:
        """Format segments as WebVTT subtitle file."""
        vtt_content = ["WEBVTT\n"]
        
        for segment in segments:
            # Format timestamps
            start_time = self._format_timestamp(segment.start_time, vtt=True)
            end_time = self._format_timestamp(segment.end_time, vtt=True)
            
            # Format text
            text_lines = self._split_text_into_lines(segment.text, 42)
            text = "\n".join(text_lines)
            
            # Create VTT entry
            vtt_entry = f"{start_time} --> {end_time}\n{text}\n"
            vtt_content.append(vtt_entry)
        
        return "\n".join(vtt_content)
    
    def _format_timestamp(self, seconds: float, vtt: bool = False) -> str:
        """Format seconds as timestamp."""
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = int(seconds % 60)
        millisecs = int((seconds % 1) * 1000)
        
        if vtt:
            return f"{hours:02d}:{minutes:02d}:{secs:02d}.{millisecs:03d}"
        else:
            return f"{hours:02d}:{minutes:02d}:{secs:02d},{millisecs:03d}"
    
    def _split_text_into_lines(self, text: str, max_chars: int) -> List[str]:
        """Split text into lines with maximum character limit."""
        words = text.split()
        lines = []
        current_line = ""
        
        for word in words:
            if len(current_line) + len(word) + 1 <= max_chars:
                current_line += (word + " ")
            else:
                if current_line:
                    lines.append(current_line.strip())
                current_line = word + " "
        
        if current_line:
            lines.append(current_line.strip())
        
        return lines


# Global instance
caption_generator = CaptionGenerator()


@caption_router.post("/generate", response_model=CaptionResponse)
async def generate_captions(
    request: CaptionRequest,
    background_tasks: BackgroundTasks
) -> CaptionResponse:
    """Generate captions from audio/video file."""
    logger.info("Starting caption generation", asset_id=request.asset_id)
    
    try:
        # TODO: Download file from S3
        # For now, use a placeholder
        temp_file = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
        temp_path = temp_file.name
        temp_file.close()
        
        # Generate captions
        response = await caption_generator.generate_captions(
            audio_path=temp_path,
            language=request.language,
            profanity_filter=request.profanity_filter
        )
        
        # Set asset ID
        response.asset_id = request.asset_id
        
        # Clean up temp file
        Path(temp_path).unlink(missing_ok=True)
        
        # Save captions to database
        background_tasks.add_task(save_captions, request.asset_id, response)
        
        return response
        
    except Exception as e:
        logger.error("Caption generation failed", error=str(e), asset_id=request.asset_id)
        raise HTTPException(status_code=500, detail=str(e))


@caption_router.post("/{asset_id}/export/srt")
async def export_srt(asset_id: str) -> str:
    """Export captions as SRT file."""
    # TODO: Get captions from database
    segments = []  # Placeholder
    
    return caption_generator.format_srt(segments)


@caption_router.post("/{asset_id}/export/vtt")
async def export_vtt(asset_id: str) -> str:
    """Export captions as WebVTT file."""
    # TODO: Get captions from database
    segments = []  # Placeholder
    
    return caption_generator.format_vtt(segments)


@caption_router.get("/styles")
async def get_caption_styles() -> List[CaptionStyle]:
    """Get available caption styles."""
    return [
        CaptionStyle(name="default", font_family="Arial", font_size=24),
        CaptionStyle(name="large", font_family="Arial", font_size=32),
        CaptionStyle(name="bold", font_family="Arial", font_size=24, font_color="#FFFF00"),
        CaptionStyle(name="minimal", font_family="Helvetica", font_size=20, background_opacity=0.5),
    ]


async def save_captions(asset_id: str, captions: CaptionResponse):
    """Save captions to database."""
    # TODO: Save to database
    logger.info("Saved captions", asset_id=asset_id, segment_count=len(captions.segments))
