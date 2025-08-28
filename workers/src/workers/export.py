"""
Export Worker - Platform presets, batch export, EDL/XML generation, signed URLs
"""

import os
import json
import uuid
from datetime import datetime, timedelta
from typing import List, Dict, Optional, Any
from pathlib import Path
import tempfile
import shutil

from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel, Field
import boto3
from botocore.exceptions import ClientError
import xml.etree.ElementTree as ET
from xml.dom import minidom

from ..core.logging import get_logger

logger = get_logger(__name__)
router = APIRouter(prefix="/export", tags=["export"])

# Platform presets
PLATFORM_PRESETS = {
    "tiktok": {
        "name": "TikTok",
        "aspect_ratio": "9:16",
        "resolution": "1080x1920",
        "max_duration": 60,
        "formats": ["mp4"],
        "codec": "h264",
        "audio_codec": "aac",
        "bitrate": "2M",
        "audio_bitrate": "128k",
        "fps": 30
    },
    "instagram": {
        "name": "Instagram",
        "aspect_ratio": "9:16",
        "resolution": "1080x1920",
        "max_duration": 60,
        "formats": ["mp4"],
        "codec": "h264",
        "audio_codec": "aac",
        "bitrate": "3M",
        "audio_bitrate": "128k",
        "fps": 30
    },
    "youtube": {
        "name": "YouTube",
        "aspect_ratio": "16:9",
        "resolution": "1920x1080",
        "max_duration": None,
        "formats": ["mp4"],
        "codec": "h264",
        "audio_codec": "aac",
        "bitrate": "8M",
        "audio_bitrate": "192k",
        "fps": 30
    },
    "twitter": {
        "name": "Twitter",
        "aspect_ratio": "16:9",
        "resolution": "1920x1080",
        "max_duration": 140,
        "formats": ["mp4"],
        "codec": "h264",
        "audio_codec": "aac",
        "bitrate": "5M",
        "audio_bitrate": "128k",
        "fps": 30
    }
}

class ExportRequest(BaseModel):
    """Export request model"""
    asset_id: str = Field(..., description="Asset ID to export")
    platform: str = Field(..., description="Platform preset (tiktok, instagram, youtube, twitter)")
    format: str = Field("mp4", description="Export format")
    quality: str = Field("high", description="Quality preset")
    include_captions: bool = Field(True, description="Include burned-in captions")
    include_audio: bool = Field(True, description="Include audio track")
    watermark: Optional[str] = Field(None, description="Watermark asset ID")
    custom_settings: Optional[Dict[str, Any]] = Field(None, description="Custom export settings")

class BatchExportRequest(BaseModel):
    """Batch export request model"""
    exports: List[ExportRequest] = Field(..., description="List of export requests")
    priority: str = Field("normal", description="Export priority")

class ExportJob(BaseModel):
    """Export job model"""
    job_id: str = Field(..., description="Export job ID")
    status: str = Field(..., description="Job status")
    progress: float = Field(0.0, description="Progress percentage")
    created_at: datetime = Field(..., description="Job creation time")
    estimated_completion: Optional[datetime] = Field(None, description="Estimated completion time")
    download_url: Optional[str] = Field(None, description="Download URL when complete")
    error_message: Optional[str] = Field(None, description="Error message if failed")

class EDLExport(BaseModel):
    """EDL export model"""
    asset_id: str = Field(..., description="Asset ID")
    timeline_data: Dict[str, Any] = Field(..., description="Timeline data")
    format: str = Field("edl", description="Export format")

class XMLExport(BaseModel):
    """XML export model"""
    asset_id: str = Field(..., description="Asset ID")
    timeline_data: Dict[str, Any] = Field(..., description="Timeline data")
    format: str = Field("xml", description="Export format")
    nle_type: str = Field("premiere", description="NLE type (premiere, davinci, finalcut)")

class ExportResult(BaseModel):
    """Export result model"""
    job_id: str = Field(..., description="Export job ID")
    status: str = Field(..., description="Export status")
    download_url: Optional[str] = Field(None, description="Signed download URL")
    expires_at: Optional[datetime] = Field(None, description="URL expiration time")
    file_size: Optional[int] = Field(None, description="File size in bytes")
    duration: Optional[float] = Field(None, description="Video duration")
    metadata: Optional[Dict[str, Any]] = Field(None, description="Export metadata")

class Exporter:
    """Export worker for video exports and format conversions"""
    
    def __init__(self):
        self.s3_client = boto3.client('s3')
        self.bucket_name = os.getenv('S3_BUCKET', 'ai-video-trailer-maker')
        self.base_url = os.getenv('S3_BASE_URL', 'https://s3.amazonaws.com')
        self.jobs: Dict[str, ExportJob] = {}
        
    def get_platform_preset(self, platform: str) -> Dict[str, Any]:
        """Get platform export preset"""
        if platform not in PLATFORM_PRESETS:
            raise ValueError(f"Unsupported platform: {platform}")
        return PLATFORM_PRESETS[platform].copy()
    
    def create_export_job(self, request: ExportRequest) -> ExportJob:
        """Create a new export job"""
        job_id = str(uuid.uuid4())
        job = ExportJob(
            job_id=job_id,
            status="queued",
            progress=0.0,
            created_at=datetime.utcnow()
        )
        self.jobs[job_id] = job
        return job
    
    def process_export(self, job_id: str, request: ExportRequest) -> ExportResult:
        """Process export job"""
        try:
            job = self.jobs[job_id]
            job.status = "processing"
            job.progress = 10.0
            
            # Get platform preset
            preset = self.get_platform_preset(request.platform)
            
            # Apply custom settings if provided
            if request.custom_settings:
                preset.update(request.custom_settings)
            
            # Simulate export process
            job.progress = 50.0
            
            # Generate signed URL
            download_url = self._generate_signed_url(job_id, request)
            
            job.progress = 100.0
            job.status = "completed"
            job.download_url = download_url
            job.estimated_completion = datetime.utcnow()
            
            return ExportResult(
                job_id=job_id,
                status="completed",
                download_url=download_url,
                expires_at=datetime.utcnow() + timedelta(hours=24),
                file_size=1024 * 1024 * 50,  # 50MB placeholder
                duration=60.0,  # 60 seconds placeholder
                metadata={
                    "platform": request.platform,
                    "format": request.format,
                    "quality": request.quality,
                    "preset": preset
                }
            )
            
        except Exception as e:
            job.status = "failed"
            job.error_message = str(e)
            logger.error(f"Export failed for job {job_id}: {e}")
            raise HTTPException(status_code=500, detail=f"Export failed: {e}")
    
    def batch_export(self, request: BatchExportRequest) -> List[ExportJob]:
        """Process batch export"""
        jobs = []
        for export_request in request.exports:
            job = self.create_export_job(export_request)
            jobs.append(job)
        return jobs
    
    def generate_edl(self, request: EDLExport) -> str:
        """Generate EDL (Edit Decision List) file"""
        edl_content = []
        edl_content.append("TITLE: AI Video Trailer")
        edl_content.append("FCM: NON-DROP FRAME")
        edl_content.append("")
        
        # Parse timeline data and generate EDL entries
        timeline = request.timeline_data
        clips = timeline.get("clips", [])
        
        for i, clip in enumerate(clips, 1):
            start_time = clip.get("start_time", 0)
            duration = clip.get("duration", 0)
            end_time = start_time + duration
            
            # Convert to EDL time format (HH:MM:SS:FF)
            start_edl = self._seconds_to_edl_time(start_time)
            end_edl = self._seconds_to_edl_time(end_time)
            
            edl_content.append(f"{i:03d}  V     C        {start_edl} {end_edl} {start_edl} {end_edl}")
            edl_content.append(f"* FROM CLIP NAME: {clip.get('name', 'Unknown')}")
            edl_content.append("")
        
        return "\n".join(edl_content)
    
    def generate_xml(self, request: XMLExport) -> str:
        """Generate XML timeline for NLE import"""
        if request.nle_type == "premiere":
            return self._generate_premiere_xml(request)
        elif request.nle_type == "davinci":
            return self._generate_davinci_xml(request)
        elif request.nle_type == "finalcut":
            return self._generate_finalcut_xml(request)
        else:
            raise ValueError(f"Unsupported NLE type: {request.nle_type}")
    
    def _generate_premiere_xml(self, request: XMLExport) -> str:
        """Generate Adobe Premiere XML"""
        root = ET.Element("xmeml", version="5")
        
        # Project element
        project = ET.SubElement(root, "project")
        ET.SubElement(project, "name").text = "AI Video Trailer"
        
        # Sequence element
        sequence = ET.SubElement(project, "sequence")
        ET.SubElement(sequence, "name").text = "Main Sequence"
        
        # Video track
        video_track = ET.SubElement(sequence, "track")
        video_track.set("type", "video")
        
        # Parse timeline data
        timeline = request.timeline_data
        clips = timeline.get("clips", [])
        
        for clip in clips:
            clip_elem = ET.SubElement(video_track, "clipitem")
            ET.SubElement(clip_elem, "name").text = clip.get("name", "Unknown")
            ET.SubElement(clip_elem, "duration").text = str(int(clip.get("duration", 0) * 30))  # Convert to frames
            ET.SubElement(clip_elem, "start").text = str(int(clip.get("start_time", 0) * 30))
            ET.SubElement(clip_elem, "end").text = str(int((clip.get("start_time", 0) + clip.get("duration", 0)) * 30))
        
        # Pretty print XML
        rough_string = ET.tostring(root, 'unicode')
        reparsed = minidom.parseString(rough_string)
        return reparsed.toprettyxml(indent="  ")
    
    def _generate_davinci_xml(self, request: XMLExport) -> str:
        """Generate DaVinci Resolve XML"""
        # Simplified DaVinci XML structure
        root = ET.Element("xmeml", version="5")
        project = ET.SubElement(root, "project")
        ET.SubElement(project, "name").text = "AI Video Trailer"
        
        sequence = ET.SubElement(project, "sequence")
        ET.SubElement(sequence, "name").text = "Main Sequence"
        
        # Add DaVinci-specific elements
        timeline = ET.SubElement(sequence, "timeline")
        ET.SubElement(timeline, "rate").text = "30"
        ET.SubElement(timeline, "timebase").text = "30"
        
        rough_string = ET.tostring(root, 'unicode')
        reparsed = minidom.parseString(rough_string)
        return reparsed.toprettyxml(indent="  ")
    
    def _generate_finalcut_xml(self, request: XMLExport) -> str:
        """Generate Final Cut Pro XML"""
        # Simplified Final Cut XML structure
        root = ET.Element("fcpxml", version="1.8")
        root.set("xmlns", "http://www.apple.com/fcpxml")
        
        project = ET.SubElement(root, "project")
        project.set("name", "AI Video Trailer")
        
        sequence = ET.SubElement(project, "sequence")
        ET.SubElement(sequence, "name").text = "Main Sequence"
        
        rough_string = ET.tostring(root, 'unicode')
        reparsed = minidom.parseString(rough_string)
        return reparsed.toprettyxml(indent="  ")
    
    def _seconds_to_edl_time(self, seconds: float) -> str:
        """Convert seconds to EDL time format (HH:MM:SS:FF)"""
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = int(seconds % 60)
        frames = int((seconds % 1) * 30)  # Assuming 30 fps
        return f"{hours:02d}:{minutes:02d}:{secs:02d}:{frames:02d}"
    
    def _generate_signed_url(self, job_id: str, request: ExportRequest) -> str:
        """Generate signed S3 URL for download"""
        try:
            key = f"exports/{job_id}/{request.platform}_{request.format}.{request.format}"
            
            # Generate presigned URL (24 hour expiration)
            url = self.s3_client.generate_presigned_url(
                'get_object',
                Params={'Bucket': self.bucket_name, 'Key': key},
                ExpiresIn=86400  # 24 hours
            )
            return url
        except ClientError as e:
            logger.error(f"Failed to generate signed URL: {e}")
            raise HTTPException(status_code=500, detail="Failed to generate download URL")
    
    def get_job_status(self, job_id: str) -> ExportJob:
        """Get export job status"""
        if job_id not in self.jobs:
            raise HTTPException(status_code=404, detail="Job not found")
        return self.jobs[job_id]
    
    def get_supported_platforms(self) -> Dict[str, Dict[str, Any]]:
        """Get supported platform presets"""
        return PLATFORM_PRESETS

# Initialize exporter
exporter = Exporter()

@router.post("/", response_model=ExportResult)
async def create_export(request: ExportRequest, background_tasks: BackgroundTasks):
    """Create a new export job"""
    try:
        job = exporter.create_export_job(request)
        background_tasks.add_task(exporter.process_export, job.job_id, request)
        return ExportResult(
            job_id=job.job_id,
            status=job.status,
            download_url=None,
            expires_at=None,
            file_size=None,
            duration=None,
            metadata=None
        )
    except Exception as e:
        logger.error(f"Failed to create export job: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/batch", response_model=List[ExportJob])
async def create_batch_export(request: BatchExportRequest):
    """Create batch export jobs"""
    try:
        return exporter.batch_export(request)
    except Exception as e:
        logger.error(f"Failed to create batch export: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/job/{job_id}", response_model=ExportJob)
async def get_export_status(job_id: str):
    """Get export job status"""
    try:
        return exporter.get_job_status(job_id)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to get job status: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/edl", response_model=Dict[str, str])
async def export_edl(request: EDLExport):
    """Export timeline as EDL file"""
    try:
        edl_content = exporter.generate_edl(request)
        return {
            "format": "edl",
            "content": edl_content,
            "filename": f"{request.asset_id}.edl"
        }
    except Exception as e:
        logger.error(f"Failed to generate EDL: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/xml", response_model=Dict[str, str])
async def export_xml(request: XMLExport):
    """Export timeline as XML file"""
    try:
        xml_content = exporter.generate_xml(request)
        return {
            "format": "xml",
            "nle_type": request.nle_type,
            "content": xml_content,
            "filename": f"{request.asset_id}_{request.nle_type}.xml"
        }
    except Exception as e:
        logger.error(f"Failed to generate XML: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/platforms", response_model=Dict[str, Dict[str, Any]])
async def get_platform_presets():
    """Get supported platform presets"""
    return exporter.get_supported_platforms()

@router.get("/{asset_id}/exports", response_model=List[ExportJob])
async def get_asset_exports(asset_id: str):
    """Get all export jobs for an asset"""
    try:
        # Filter jobs by asset_id (in a real implementation, this would query a database)
        asset_jobs = [job for job in exporter.jobs.values() if hasattr(job, 'asset_id') and job.asset_id == asset_id]
        return asset_jobs
    except Exception as e:
        logger.error(f"Failed to get asset exports: {e}")
        raise HTTPException(status_code=500, detail=str(e))
