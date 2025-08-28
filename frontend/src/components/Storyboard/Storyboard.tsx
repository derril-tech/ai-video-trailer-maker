'use client';

import React, { useState, useEffect } from 'react';
import {
    PlayIcon,
    PauseIcon,
    EyeIcon,
    StarIcon,
    ClockIcon,
    VideoCameraIcon,
    SpeakerWaveIcon
} from '@heroicons/react/24/outline';
import { StarIcon as StarIconSolid } from '@heroicons/react/24/solid';
import { toast } from 'react-hot-toast';

interface Segment {
    id: string;
    startTime: number;
    endTime: number;
    duration: number;
    score: number;
    thumbnail?: string;
    type: 'speech' | 'action' | 'reaction' | 'transition';
    metadata: {
        faces?: number;
        motion?: number;
        audio?: number;
        emotion?: string;
        keywords?: string[];
    };
}

interface StoryboardProps {
    assetId: string;
    onSegmentSelect?: (segment: Segment) => void;
}

export default function Storyboard({ assetId, onSegmentSelect }: StoryboardProps) {
    const [segments, setSegments] = useState<Segment[]>([]);
    const [filteredSegments, setFilteredSegments] = useState<Segment[]>([]);
    const [selectedSegments, setSelectedSegments] = useState<string[]>([]);
    const [sortBy, setSortBy] = useState<'score' | 'duration' | 'startTime'>('score');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
    const [filterType, setFilterType] = useState<'all' | 'speech' | 'action' | 'reaction' | 'transition'>('all');
    const [minScore, setMinScore] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [playingSegment, setPlayingSegment] = useState<string | null>(null);

    // Mock data for demonstration
    useEffect(() => {
        const mockSegments: Segment[] = [
            {
                id: 'seg_1',
                startTime: 0,
                endTime: 15,
                duration: 15,
                score: 0.95,
                type: 'speech',
                metadata: {
                    faces: 2,
                    motion: 0.3,
                    audio: 0.9,
                    emotion: 'excited',
                    keywords: ['introduction', 'welcome', 'excited']
                }
            },
            {
                id: 'seg_2',
                startTime: 45,
                endTime: 60,
                duration: 15,
                score: 0.88,
                type: 'action',
                metadata: {
                    faces: 1,
                    motion: 0.8,
                    audio: 0.4,
                    emotion: 'focused',
                    keywords: ['demonstration', 'hands-on', 'interactive']
                }
            },
            {
                id: 'seg_3',
                startTime: 120,
                endTime: 135,
                duration: 15,
                score: 0.92,
                type: 'reaction',
                metadata: {
                    faces: 3,
                    motion: 0.6,
                    audio: 0.7,
                    emotion: 'surprised',
                    keywords: ['reaction', 'surprise', 'amazement']
                }
            },
            {
                id: 'seg_4',
                startTime: 180,
                endTime: 195,
                duration: 15,
                score: 0.85,
                type: 'speech',
                metadata: {
                    faces: 1,
                    motion: 0.2,
                    audio: 0.95,
                    emotion: 'confident',
                    keywords: ['conclusion', 'summary', 'key points']
                }
            },
            {
                id: 'seg_5',
                startTime: 240,
                endTime: 255,
                duration: 15,
                score: 0.78,
                type: 'transition',
                metadata: {
                    faces: 0,
                    motion: 0.4,
                    audio: 0.3,
                    emotion: 'neutral',
                    keywords: ['transition', 'setup', 'preparation']
                }
            }
        ];

        setSegments(mockSegments);
        setFilteredSegments(mockSegments);
        setIsLoading(false);
    }, [assetId]);

    // Filter and sort segments
    useEffect(() => {
        let filtered = segments.filter(segment => {
            const matchesType = filterType === 'all' || segment.type === filterType;
            const matchesScore = segment.score >= minScore;
            return matchesType && matchesScore;
        });

        // Sort segments
        filtered.sort((a, b) => {
            let aValue: any, bValue: any;

            switch (sortBy) {
                case 'score':
                    aValue = a.score;
                    bValue = b.score;
                    break;
                case 'duration':
                    aValue = a.duration;
                    bValue = b.duration;
                    break;
                case 'startTime':
                    aValue = a.startTime;
                    bValue = b.startTime;
                    break;
                default:
                    aValue = a.score;
                    bValue = b.score;
            }

            if (sortOrder === 'asc') {
                return aValue > bValue ? 1 : -1;
            } else {
                return aValue < bValue ? 1 : -1;
            }
        });

        setFilteredSegments(filtered);
    }, [segments, sortBy, sortOrder, filterType, minScore]);

    const formatTime = (seconds: number) => {
        const minutes = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    };

    const formatTimeRange = (start: number, end: number) => {
        return `${formatTime(start)} - ${formatTime(end)}`;
    };

    const getTypeIcon = (type: Segment['type']) => {
        switch (type) {
            case 'speech':
                return <SpeakerWaveIcon className="h-5 w-5 text-blue-500" />;
            case 'action':
                return <VideoCameraIcon className="h-5 w-5 text-green-500" />;
            case 'reaction':
                return <StarIcon className="h-5 w-5 text-yellow-500" />;
            case 'transition':
                return <ClockIcon className="h-5 w-5 text-gray-500" />;
            default:
                return <VideoCameraIcon className="h-5 w-5 text-gray-500" />;
        }
    };

    const getTypeColor = (type: Segment['type']) => {
        switch (type) {
            case 'speech':
                return 'bg-blue-100 text-blue-800';
            case 'action':
                return 'bg-green-100 text-green-800';
            case 'reaction':
                return 'bg-yellow-100 text-yellow-800';
            case 'transition':
                return 'bg-gray-100 text-gray-800';
            default:
                return 'bg-gray-100 text-gray-800';
        }
    };

    const getScoreColor = (score: number) => {
        if (score >= 0.9) return 'text-green-600';
        if (score >= 0.7) return 'text-yellow-600';
        return 'text-red-600';
    };

    const handleSegmentSelect = (segmentId: string) => {
        setSelectedSegments(prev =>
            prev.includes(segmentId)
                ? prev.filter(id => id !== segmentId)
                : [...prev, segmentId]
        );
    };

    const handleSegmentClick = (segment: Segment) => {
        if (onSegmentSelect) {
            onSegmentSelect(segment);
        }
        toast.success(`Selected segment: ${formatTimeRange(segment.startTime, segment.endTime)}`);
    };

    const handlePlaySegment = (segment: Segment) => {
        setPlayingSegment(segment.id);
        toast.success(`Playing segment: ${formatTimeRange(segment.startTime, segment.endTime)}`);

        // Simulate playing for segment duration
        setTimeout(() => {
            setPlayingSegment(null);
        }, segment.duration * 1000);
    };

    const handleSelectAll = () => {
        if (selectedSegments.length === filteredSegments.length) {
            setSelectedSegments([]);
        } else {
            setSelectedSegments(filteredSegments.map(segment => segment.id));
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
            </div>
        );
    }

    return (
        <div className="w-full max-w-7xl mx-auto p-6">
            <div className="mb-8">
                <h1 className="text-3xl font-bold text-gray-900 mb-2">Storyboard</h1>
                <p className="text-gray-600">
                    Review and select the best segments from your video analysis
                </p>
            </div>

            {/* Controls */}
            <div className="bg-white border border-gray-200 rounded-lg p-4 mb-6">
                <div className="flex flex-col md:flex-row gap-4 items-center">
                    {/* Type Filter */}
                    <div className="flex gap-2">
                        <select
                            value={filterType}
                            onChange={(e) => setFilterType(e.target.value as any)}
                            className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        >
                            <option value="all">All Types</option>
                            <option value="speech">Speech</option>
                            <option value="action">Action</option>
                            <option value="reaction">Reaction</option>
                            <option value="transition">Transition</option>
                        </select>

                        {/* Sort */}
                        <select
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value as any)}
                            className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        >
                            <option value="score">Score</option>
                            <option value="duration">Duration</option>
                            <option value="startTime">Start Time</option>
                        </select>

                        {/* Sort Order */}
                        <button
                            onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                            className="px-3 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                        >
                            {sortOrder === 'asc' ? '↑' : '↓'}
                        </button>
                    </div>

                    {/* Score Filter */}
                    <div className="flex items-center gap-2">
                        <label className="text-sm text-gray-700">Min Score:</label>
                        <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.1"
                            value={minScore}
                            onChange={(e) => setMinScore(parseFloat(e.target.value))}
                            className="w-24"
                        />
                        <span className="text-sm text-gray-600 w-8">{minScore.toFixed(1)}</span>
                    </div>

                    {/* Select All */}
                    <label className="flex items-center">
                        <input
                            type="checkbox"
                            checked={selectedSegments.length === filteredSegments.length && filteredSegments.length > 0}
                            onChange={handleSelectAll}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="ml-2 text-sm text-gray-700">Select All</span>
                    </label>
                </div>
            </div>

            {/* Segments Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredSegments.map((segment) => (
                    <div
                        key={segment.id}
                        className={`bg-white border rounded-lg p-4 cursor-pointer transition-all hover:shadow-md ${selectedSegments.includes(segment.id) ? 'ring-2 ring-blue-500' : 'border-gray-200'
                            }`}
                        onClick={() => handleSegmentClick(segment)}
                    >
                        {/* Segment Header */}
                        <div className="flex items-start justify-between mb-3">
                            <div className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    checked={selectedSegments.includes(segment.id)}
                                    onChange={(e) => {
                                        e.stopPropagation();
                                        handleSegmentSelect(segment.id);
                                    }}
                                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                />
                                {getTypeIcon(segment.type)}
                                <span className={`px-2 py-1 text-xs font-medium rounded-full ${getTypeColor(segment.type)}`}>
                                    {segment.type}
                                </span>
                            </div>

                            <div className="flex items-center gap-1">
                                <StarIconSolid className="h-4 w-4 text-yellow-500" />
                                <span className={`text-sm font-medium ${getScoreColor(segment.score)}`}>
                                    {(segment.score * 100).toFixed(0)}%
                                </span>
                            </div>
                        </div>

                        {/* Thumbnail Placeholder */}
                        <div className="bg-gray-100 rounded-lg h-32 mb-3 flex items-center justify-center">
                            <VideoCameraIcon className="h-8 w-8 text-gray-400" />
                        </div>

                        {/* Segment Info */}
                        <div className="mb-3">
                            <h3 className="font-medium text-gray-900 mb-1">
                                {formatTimeRange(segment.startTime, segment.endTime)}
                            </h3>
                            <p className="text-sm text-gray-500">
                                Duration: {formatTime(segment.duration)}
                            </p>
                        </div>

                        {/* Metadata */}
                        <div className="mb-3 text-xs text-gray-500 space-y-1">
                            {segment.metadata.faces !== undefined && (
                                <p>👥 {segment.metadata.faces} faces</p>
                            )}
                            {segment.metadata.motion !== undefined && (
                                <p>🎬 Motion: {(segment.metadata.motion * 100).toFixed(0)}%</p>
                            )}
                            {segment.metadata.audio !== undefined && (
                                <p>🔊 Audio: {(segment.metadata.audio * 100).toFixed(0)}%</p>
                            )}
                            {segment.metadata.emotion && (
                                <p>😊 {segment.metadata.emotion}</p>
                            )}
                        </div>

                        {/* Keywords */}
                        {segment.metadata.keywords && segment.metadata.keywords.length > 0 && (
                            <div className="mb-3">
                                <div className="flex flex-wrap gap-1">
                                    {segment.metadata.keywords.slice(0, 3).map((keyword, index) => (
                                        <span
                                            key={index}
                                            className="px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded"
                                        >
                                            {keyword}
                                        </span>
                                    ))}
                                    {segment.metadata.keywords.length > 3 && (
                                        <span className="px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded">
                                            +{segment.metadata.keywords.length - 3}
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Actions */}
                        <div className="flex gap-2">
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handlePlaySegment(segment);
                                }}
                                className="flex-1 flex items-center justify-center gap-1 px-3 py-1 text-sm text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded"
                                disabled={playingSegment === segment.id}
                            >
                                {playingSegment === segment.id ? (
                                    <PauseIcon className="h-4 w-4" />
                                ) : (
                                    <PlayIcon className="h-4 w-4" />
                                )}
                                {playingSegment === segment.id ? 'Playing...' : 'Play'}
                            </button>

                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleSegmentClick(segment);
                                }}
                                className="flex items-center justify-center px-3 py-1 text-sm text-gray-600 hover:text-gray-800 hover:bg-gray-50 rounded"
                            >
                                <EyeIcon className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                ))}
            </div>

            {/* Empty State */}
            {filteredSegments.length === 0 && (
                <div className="text-center py-12">
                    <VideoCameraIcon className="mx-auto h-12 w-12 text-gray-400 mb-4" />
                    <h3 className="text-lg font-medium text-gray-900 mb-2">No segments found</h3>
                    <p className="text-gray-500">
                        {filterType !== 'all' || minScore > 0
                            ? 'Try adjusting your filters'
                            : 'Run video analysis to generate segments'
                        }
                    </p>
                </div>
            )}

            {/* Summary */}
            {filteredSegments.length > 0 && (
                <div className="mt-6 bg-gray-50 rounded-lg p-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                        <div>
                            <p className="text-2xl font-bold text-gray-900">
                                {filteredSegments.length}
                            </p>
                            <p className="text-sm text-gray-500">Total Segments</p>
                        </div>
                        <div>
                            <p className="text-2xl font-bold text-blue-600">
                                {selectedSegments.length}
                            </p>
                            <p className="text-sm text-gray-500">Selected</p>
                        </div>
                        <div>
                            <p className="text-2xl font-bold text-green-600">
                                {formatTime(filteredSegments.reduce((sum, seg) => sum + seg.duration, 0))}
                            </p>
                            <p className="text-sm text-gray-500">Total Duration</p>
                        </div>
                        <div>
                            <p className="text-2xl font-bold text-yellow-600">
                                {(filteredSegments.reduce((sum, seg) => sum + seg.score, 0) / filteredSegments.length * 100).toFixed(0)}%
                            </p>
                            <p className="text-sm text-gray-500">Avg Score</p>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
