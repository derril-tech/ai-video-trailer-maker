'use client';

import React, { useState, useEffect } from 'react';
import {
    MagnifyingGlassIcon,
    FunnelIcon,
    VideoCameraIcon,
    DocumentIcon,
    PlayIcon,
    PauseIcon,
    EyeIcon,
    TrashIcon
} from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';

interface Asset {
    id: string;
    name: string;
    type: 'video' | 'audio' | 'image';
    size: number;
    duration?: number;
    thumbnail?: string;
    status: 'processing' | 'ready' | 'error';
    uploadedAt: string;
    metadata?: {
        width?: number;
        height?: number;
        fps?: number;
        bitrate?: number;
        codec?: string;
    };
}

interface AssetsProps {
    workspaceId: string;
}

export default function Assets({ workspaceId }: AssetsProps) {
    const [assets, setAssets] = useState<Asset[]>([]);
    const [filteredAssets, setFilteredAssets] = useState<Asset[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterType, setFilterType] = useState<'all' | 'video' | 'audio' | 'image'>('all');
    const [filterStatus, setFilterStatus] = useState<'all' | 'processing' | 'ready' | 'error'>('all');
    const [sortBy, setSortBy] = useState<'name' | 'date' | 'size' | 'duration'>('date');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
    const [isLoading, setIsLoading] = useState(true);
    const [selectedAssets, setSelectedAssets] = useState<string[]>([]);

    // Mock data for demonstration
    useEffect(() => {
        const mockAssets: Asset[] = [
            {
                id: 'asset_1',
                name: 'interview_001.mp4',
                type: 'video',
                size: 1024 * 1024 * 150, // 150MB
                duration: 1800, // 30 minutes
                status: 'ready',
                uploadedAt: '2024-01-15T10:30:00Z',
                metadata: {
                    width: 1920,
                    height: 1080,
                    fps: 30,
                    bitrate: 5000000,
                    codec: 'h264'
                }
            },
            {
                id: 'asset_2',
                name: 'background_music.mp3',
                type: 'audio',
                size: 1024 * 1024 * 8, // 8MB
                duration: 240, // 4 minutes
                status: 'ready',
                uploadedAt: '2024-01-15T09:15:00Z'
            },
            {
                id: 'asset_3',
                name: 'presentation_002.mp4',
                type: 'video',
                size: 1024 * 1024 * 75, // 75MB
                duration: 900, // 15 minutes
                status: 'processing',
                uploadedAt: '2024-01-15T11:45:00Z'
            },
            {
                id: 'asset_4',
                name: 'logo.png',
                type: 'image',
                size: 1024 * 512, // 512KB
                status: 'ready',
                uploadedAt: '2024-01-14T16:20:00Z',
                metadata: {
                    width: 800,
                    height: 600
                }
            }
        ];

        setAssets(mockAssets);
        setFilteredAssets(mockAssets);
        setIsLoading(false);
    }, []);

    // Filter and sort assets
    useEffect(() => {
        let filtered = assets.filter(asset => {
            const matchesSearch = asset.name.toLowerCase().includes(searchTerm.toLowerCase());
            const matchesType = filterType === 'all' || asset.type === filterType;
            const matchesStatus = filterStatus === 'all' || asset.status === filterStatus;

            return matchesSearch && matchesType && matchesStatus;
        });

        // Sort assets
        filtered.sort((a, b) => {
            let aValue: any, bValue: any;

            switch (sortBy) {
                case 'name':
                    aValue = a.name;
                    bValue = b.name;
                    break;
                case 'date':
                    aValue = new Date(a.uploadedAt);
                    bValue = new Date(b.uploadedAt);
                    break;
                case 'size':
                    aValue = a.size;
                    bValue = b.size;
                    break;
                case 'duration':
                    aValue = a.duration || 0;
                    bValue = b.duration || 0;
                    break;
                default:
                    aValue = a.name;
                    bValue = b.name;
            }

            if (sortOrder === 'asc') {
                return aValue > bValue ? 1 : -1;
            } else {
                return aValue < bValue ? 1 : -1;
            }
        });

        setFilteredAssets(filtered);
    }, [assets, searchTerm, filterType, filterStatus, sortBy, sortOrder]);

    const formatFileSize = (bytes: number) => {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    const formatDuration = (seconds: number) => {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;

        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        }
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    };

    const formatDate = (dateString: string) => {
        return new Date(dateString).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const getAssetIcon = (asset: Asset) => {
        switch (asset.type) {
            case 'video':
                return <VideoCameraIcon className="h-8 w-8 text-blue-500" />;
            case 'audio':
                return <DocumentIcon className="h-8 w-8 text-green-500" />;
            case 'image':
                return <DocumentIcon className="h-8 w-8 text-purple-500" />;
            default:
                return <DocumentIcon className="h-8 w-8 text-gray-500" />;
        }
    };

    const getStatusColor = (status: Asset['status']) => {
        switch (status) {
            case 'processing':
                return 'text-yellow-600 bg-yellow-100';
            case 'ready':
                return 'text-green-600 bg-green-100';
            case 'error':
                return 'text-red-600 bg-red-100';
            default:
                return 'text-gray-600 bg-gray-100';
        }
    };

    const handleAssetSelect = (assetId: string) => {
        setSelectedAssets(prev =>
            prev.includes(assetId)
                ? prev.filter(id => id !== assetId)
                : [...prev, assetId]
        );
    };

    const handleSelectAll = () => {
        if (selectedAssets.length === filteredAssets.length) {
            setSelectedAssets([]);
        } else {
            setSelectedAssets(filteredAssets.map(asset => asset.id));
        }
    };

    const handleDeleteSelected = () => {
        if (selectedAssets.length === 0) {
            toast.error('No assets selected');
            return;
        }

        if (confirm(`Are you sure you want to delete ${selectedAssets.length} asset(s)?`)) {
            setAssets(prev => prev.filter(asset => !selectedAssets.includes(asset.id)));
            setSelectedAssets([]);
            toast.success(`${selectedAssets.length} asset(s) deleted`);
        }
    };

    const handlePreview = (asset: Asset) => {
        toast.success(`Previewing ${asset.name}`);
        // TODO: Implement preview functionality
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
                <h1 className="text-3xl font-bold text-gray-900 mb-2">Assets</h1>
                <p className="text-gray-600">
                    Manage your uploaded video, audio, and image files
                </p>
            </div>

            {/* Search and Filters */}
            <div className="bg-white border border-gray-200 rounded-lg p-4 mb-6">
                <div className="flex flex-col md:flex-row gap-4">
                    {/* Search */}
                    <div className="flex-1">
                        <div className="relative">
                            <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Search assets..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            />
                        </div>
                    </div>

                    {/* Type Filter */}
                    <div className="flex gap-2">
                        <select
                            value={filterType}
                            onChange={(e) => setFilterType(e.target.value as any)}
                            className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        >
                            <option value="all">All Types</option>
                            <option value="video">Video</option>
                            <option value="audio">Audio</option>
                            <option value="image">Image</option>
                        </select>

                        {/* Status Filter */}
                        <select
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value as any)}
                            className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        >
                            <option value="all">All Status</option>
                            <option value="processing">Processing</option>
                            <option value="ready">Ready</option>
                            <option value="error">Error</option>
                        </select>

                        {/* Sort */}
                        <select
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value as any)}
                            className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        >
                            <option value="date">Date</option>
                            <option value="name">Name</option>
                            <option value="size">Size</option>
                            <option value="duration">Duration</option>
                        </select>

                        {/* Sort Order */}
                        <button
                            onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                            className="px-3 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                        >
                            {sortOrder === 'asc' ? '↑' : '↓'}
                        </button>
                    </div>
                </div>
            </div>

            {/* Actions */}
            <div className="flex justify-between items-center mb-4">
                <div className="flex items-center gap-4">
                    <label className="flex items-center">
                        <input
                            type="checkbox"
                            checked={selectedAssets.length === filteredAssets.length && filteredAssets.length > 0}
                            onChange={handleSelectAll}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="ml-2 text-sm text-gray-700">Select All</span>
                    </label>

                    {selectedAssets.length > 0 && (
                        <button
                            onClick={handleDeleteSelected}
                            className="flex items-center gap-2 px-3 py-1 text-sm text-red-600 hover:text-red-800"
                        >
                            <TrashIcon className="h-4 w-4" />
                            Delete Selected ({selectedAssets.length})
                        </button>
                    )}
                </div>

                <div className="text-sm text-gray-500">
                    {filteredAssets.length} of {assets.length} assets
                </div>
            </div>

            {/* Assets Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {filteredAssets.map((asset) => (
                    <div
                        key={asset.id}
                        className={`bg-white border rounded-lg p-4 cursor-pointer transition-all hover:shadow-md ${selectedAssets.includes(asset.id) ? 'ring-2 ring-blue-500' : 'border-gray-200'
                            }`}
                        onClick={() => handleAssetSelect(asset.id)}
                    >
                        {/* Asset Header */}
                        <div className="flex items-start justify-between mb-3">
                            <div className="flex items-center gap-3">
                                <input
                                    type="checkbox"
                                    checked={selectedAssets.includes(asset.id)}
                                    onChange={(e) => {
                                        e.stopPropagation();
                                        handleAssetSelect(asset.id);
                                    }}
                                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                />
                                {getAssetIcon(asset)}
                            </div>

                            <span className={`px-2 py-1 text-xs font-medium rounded-full ${getStatusColor(asset.status)}`}>
                                {asset.status}
                            </span>
                        </div>

                        {/* Asset Info */}
                        <div className="mb-3">
                            <h3 className="font-medium text-gray-900 truncate" title={asset.name}>
                                {asset.name}
                            </h3>
                            <p className="text-sm text-gray-500">
                                {formatFileSize(asset.size)}
                                {asset.duration && ` • ${formatDuration(asset.duration)}`}
                            </p>
                            <p className="text-xs text-gray-400 mt-1">
                                {formatDate(asset.uploadedAt)}
                            </p>
                        </div>

                        {/* Metadata */}
                        {asset.metadata && (
                            <div className="mb-3 text-xs text-gray-500 space-y-1">
                                {asset.metadata.width && asset.metadata.height && (
                                    <p>{asset.metadata.width}×{asset.metadata.height}</p>
                                )}
                                {asset.metadata.fps && (
                                    <p>{asset.metadata.fps} FPS</p>
                                )}
                                {asset.metadata.codec && (
                                    <p>{asset.metadata.codec.toUpperCase()}</p>
                                )}
                            </div>
                        )}

                        {/* Actions */}
                        <div className="flex gap-2">
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handlePreview(asset);
                                }}
                                className="flex-1 flex items-center justify-center gap-1 px-3 py-1 text-sm text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded"
                            >
                                <EyeIcon className="h-4 w-4" />
                                Preview
                            </button>
                        </div>
                    </div>
                ))}
            </div>

            {/* Empty State */}
            {filteredAssets.length === 0 && (
                <div className="text-center py-12">
                    <DocumentIcon className="mx-auto h-12 w-12 text-gray-400 mb-4" />
                    <h3 className="text-lg font-medium text-gray-900 mb-2">No assets found</h3>
                    <p className="text-gray-500">
                        {searchTerm || filterType !== 'all' || filterStatus !== 'all'
                            ? 'Try adjusting your search or filters'
                            : 'Upload your first asset to get started'
                        }
                    </p>
                </div>
            )}
        </div>
    );
}
