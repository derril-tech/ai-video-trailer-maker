'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Play, Pause, SkipBack, SkipForward, Volume2, Settings } from 'lucide-react';

import { TimelineTrack } from './TimelineTrack';
import { BeatGrid } from './BeatGrid';
import { SegmentList } from './SegmentList';
import { Controls } from './Controls';
import { useTimeline } from '@/hooks/useTimeline';
import { useVideoPlayer } from '@/hooks/useVideoPlayer';
import { TimelineSegment, TimelineCut } from '@/types/timeline';

interface TimelineEditorProps {
    projectId: string;
    assetId: string;
    initialSegments?: TimelineSegment[];
    onSave?: (segments: TimelineSegment[]) => void;
}

export const TimelineEditor: React.FC<TimelineEditorProps> = ({
    projectId,
    assetId,
    initialSegments = [],
    onSave,
}) => {
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const [zoom, setZoom] = useState(1);
    const [selectedSegment, setSelectedSegment] = useState<string | null>(null);

    const {
        segments,
        cuts,
        addSegment,
        removeSegment,
        updateSegment,
        reorderSegments,
        generateEditPlan,
        loading,
        error,
    } = useTimeline(projectId, assetId);

    const {
        videoRef,
        currentTime: videoTime,
        duration: videoDuration,
        isPlaying: videoIsPlaying,
        play,
        pause,
        seek,
        setVolume,
    } = useVideoPlayer();

    // Sync video player with timeline
    useEffect(() => {
        setCurrentTime(videoTime);
        setDuration(videoDuration);
        setIsPlaying(videoIsPlaying);
    }, [videoTime, videoDuration, videoIsPlaying]);

    // Handle timeline scrubbing
    const handleTimelineSeek = useCallback((time: number) => {
        seek(time);
    }, [seek]);

    // Handle play/pause
    const handlePlayPause = useCallback(() => {
        if (isPlaying) {
            pause();
        } else {
            play();
        }
    }, [isPlaying, play, pause]);

    // Handle segment selection
    const handleSegmentSelect = useCallback((segmentId: string) => {
        setSelectedSegment(segmentId);
    }, []);

    // Handle segment update
    const handleSegmentUpdate = useCallback((segmentId: string, updates: Partial<TimelineSegment>) => {
        updateSegment(segmentId, updates);
    }, [updateSegment]);

    // Handle segment removal
    const handleSegmentRemove = useCallback((segmentId: string) => {
        removeSegment(segmentId);
        if (selectedSegment === segmentId) {
            setSelectedSegment(null);
        }
    }, [removeSegment, selectedSegment]);

    // Handle edit plan generation
    const handleGenerateEditPlan = useCallback(async (options: any) => {
        try {
            await generateEditPlan(options);
        } catch (error) {
            console.error('Failed to generate edit plan:', error);
        }
    }, [generateEditPlan]);

    // Handle save
    const handleSave = useCallback(() => {
        if (onSave) {
            onSave(segments);
        }
    }, [segments, onSave]);

    if (loading) {
        return (
            <div className="flex items-center justify-center h-96">
                <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary-500"></div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex items-center justify-center h-96">
                <div className="text-red-500">Error: {error}</div>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full bg-gray-900 text-white">
            {/* Video Player */}
            <div className="relative bg-black">
                <video
                    ref={videoRef}
                    className="w-full h-64 object-contain"
                    src={`/api/assets/${assetId}/stream`}
                    onLoadedMetadata={() => setDuration(videoDuration)}
                />

                {/* Video Controls Overlay */}
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                            <button
                                onClick={handlePlayPause}
                                className="p-2 rounded-full bg-white/20 hover:bg-white/30 transition-colors"
                            >
                                {isPlaying ? <Pause size={16} /> : <Play size={16} />}
                            </button>

                            <button
                                onClick={() => seek(Math.max(0, currentTime - 10))}
                                className="p-2 rounded-full bg-white/20 hover:bg-white/30 transition-colors"
                            >
                                <SkipBack size={16} />
                            </button>

                            <button
                                onClick={() => seek(Math.min(duration, currentTime + 10))}
                                className="p-2 rounded-full bg-white/20 hover:bg-white/30 transition-colors"
                            >
                                <SkipForward size={16} />
                            </button>

                            <div className="flex items-center space-x-2">
                                <Volume2 size={16} />
                                <input
                                    type="range"
                                    min="0"
                                    max="1"
                                    step="0.1"
                                    defaultValue="1"
                                    onChange={(e) => setVolume(parseFloat(e.target.value))}
                                    className="w-20"
                                />
                            </div>
                        </div>

                        <div className="text-sm">
                            {formatTime(currentTime)} / {formatTime(duration)}
                        </div>
                    </div>
                </div>
            </div>

            {/* Timeline Controls */}
            <div className="flex items-center justify-between p-4 border-b border-gray-700">
                <div className="flex items-center space-x-4">
                    <button
                        onClick={() => handleGenerateEditPlan({ targetDuration: 30 })}
                        className="px-4 py-2 bg-primary-600 hover:bg-primary-700 rounded-md transition-colors"
                    >
                        Generate Edit Plan
                    </button>

                    <button
                        onClick={handleSave}
                        className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-md transition-colors"
                    >
                        Save Timeline
                    </button>
                </div>

                <div className="flex items-center space-x-2">
                    <span className="text-sm">Zoom:</span>
                    <input
                        type="range"
                        min="0.1"
                        max="3"
                        step="0.1"
                        value={zoom}
                        onChange={(e) => setZoom(parseFloat(e.target.value))}
                        className="w-20"
                    />
                    <span className="text-sm">{Math.round(zoom * 100)}%</span>
                </div>
            </div>

            {/* Timeline Content */}
            <div className="flex flex-1 overflow-hidden">
                {/* Segment List */}
                <div className="w-80 border-r border-gray-700 overflow-y-auto">
                    <SegmentList
                        segments={segments}
                        selectedSegment={selectedSegment}
                        onSegmentSelect={handleSegmentSelect}
                        onSegmentUpdate={handleSegmentUpdate}
                        onSegmentRemove={handleSegmentRemove}
                    />
                </div>

                {/* Timeline Tracks */}
                <div className="flex-1 flex flex-col">
                    {/* Beat Grid */}
                    <div className="h-12 border-b border-gray-700">
                        <BeatGrid
                            duration={duration}
                            zoom={zoom}
                            currentTime={currentTime}
                            onSeek={handleTimelineSeek}
                        />
                    </div>

                    {/* Timeline Tracks */}
                    <div className="flex-1 overflow-auto">
                        <TimelineTrack
                            segments={segments}
                            cuts={cuts}
                            duration={duration}
                            zoom={zoom}
                            currentTime={currentTime}
                            selectedSegment={selectedSegment}
                            onSegmentSelect={handleSegmentSelect}
                            onSegmentUpdate={handleSegmentUpdate}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

// Utility function to format time
function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}
