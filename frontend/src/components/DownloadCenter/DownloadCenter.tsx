'use client';

import React, { useState, useEffect } from 'react';
import {
    ArrowDownTrayIcon,
    DocumentTextIcon,
    ClockIcon,
    CheckCircleIcon,
    XCircleIcon,
    ExclamationTriangleIcon,
    MagnifyingGlassIcon,
    FunnelIcon
} from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';

interface ExportJob {
    job_id: string;
    status: 'queued' | 'processing' | 'completed' | 'failed';
    progress: number;
    created_at: string;
    estimated_completion?: string;
    download_url?: string;
    error_message?: string;
    asset_id: string;
    platform: string;
    format: string;
    quality: string;
    file_size?: number;
    duration?: number;
    metadata?: Record<string, any>;
}

interface LicenseManifest {
    job_id: string;
    asset_id: string;
    platform: string;
    format: string;
    quality: string;
    created_at: string;
    expires_at: string;
    file_size: number;
    duration: number;
    license_terms: string;
    usage_rights: string[];
    attribution_required: boolean;
    commercial_use: boolean;
    modifications_allowed: boolean;
    distribution_terms: string;
}

interface DownloadCenterProps {
    workspaceId: string;
}

export default function DownloadCenter({ workspaceId }: DownloadCenterProps) {
    const [exports, setExports] = useState<ExportJob[]>([]);
    const [filteredExports, setFilteredExports] = useState<ExportJob[]>([]);
    const [searchTerm, setSearchTerm] = useState<string>('');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [platformFilter, setPlatformFilter] = useState<string>('all');
    const [sortBy, setSortBy] = useState<string>('created_at');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [selectedExport, setSelectedExport] = useState<ExportJob | null>(null);
    const [showLicenseModal, setShowLicenseModal] = useState<boolean>(false);

    useEffect(() => {
        fetchExports();
    }, [workspaceId]);

    useEffect(() => {
        filterAndSortExports();
    }, [exports, searchTerm, statusFilter, platformFilter, sortBy, sortOrder]);

    const fetchExports = async () => {
        try {
            setIsLoading(true);
            // In a real implementation, this would fetch from the API
            // For now, we'll simulate with mock data
            const mockExports: ExportJob[] = [
                {
                    job_id: 'export-001',
                    status: 'completed',
                    progress: 100,
                    created_at: new Date(Date.now() - 3600000).toISOString(),
                    download_url: 'https://example.com/download/export-001.mp4',
                    asset_id: 'asset-001',
                    platform: 'tiktok',
                    format: 'mp4',
                    quality: 'high',
                    file_size: 52428800, // 50MB
                    duration: 60.0,
                    metadata: {
                        resolution: '1080x1920',
                        bitrate: '2M',
                        fps: 30
                    }
                },
                {
                    job_id: 'export-002',
                    status: 'processing',
                    progress: 75,
                    created_at: new Date(Date.now() - 1800000).toISOString(),
                    asset_id: 'asset-002',
                    platform: 'youtube',
                    format: 'mp4',
                    quality: 'high',
                    metadata: {
                        resolution: '1920x1080',
                        bitrate: '8M',
                        fps: 30
                    }
                },
                {
                    job_id: 'export-003',
                    status: 'failed',
                    progress: 0,
                    created_at: new Date(Date.now() - 900000).toISOString(),
                    error_message: 'FFmpeg processing failed',
                    asset_id: 'asset-003',
                    platform: 'instagram',
                    format: 'mp4',
                    quality: 'high'
                }
            ];

            setExports(mockExports);
        } catch (error) {
            console.error('Failed to fetch exports:', error);
            toast.error('Failed to load exports');
        } finally {
            setIsLoading(false);
        }
    };

    const filterAndSortExports = () => {
        let filtered = exports;

        // Apply search filter
        if (searchTerm) {
            filtered = filtered.filter(exp =>
                exp.job_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
                exp.asset_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
                exp.platform.toLowerCase().includes(searchTerm.toLowerCase())
            );
        }

        // Apply status filter
        if (statusFilter !== 'all') {
            filtered = filtered.filter(exp => exp.status === statusFilter);
        }

        // Apply platform filter
        if (platformFilter !== 'all') {
            filtered = filtered.filter(exp => exp.platform === platformFilter);
        }

        // Apply sorting
        filtered.sort((a, b) => {
            let aValue: any, bValue: any;

            switch (sortBy) {
                case 'created_at':
                    aValue = new Date(a.created_at).getTime();
                    bValue = new Date(b.created_at).getTime();
                    break;
                case 'status':
                    aValue = a.status;
                    bValue = b.status;
                    break;
                case 'platform':
                    aValue = a.platform;
                    bValue = b.platform;
                    break;
                case 'file_size':
                    aValue = a.file_size || 0;
                    bValue = b.file_size || 0;
                    break;
                default:
                    aValue = a[sortBy as keyof ExportJob];
                    bValue = b[sortBy as keyof ExportJob];
            }

            if (sortOrder === 'asc') {
                return aValue > bValue ? 1 : -1;
            } else {
                return aValue < bValue ? 1 : -1;
            }
        });

        setFilteredExports(filtered);
    };

    const downloadExport = async (exportJob: ExportJob) => {
        if (!exportJob.download_url) {
            toast.error('Download URL not available');
            return;
        }

        try {
            const response = await fetch(exportJob.download_url);
            if (response.ok) {
                const blob = await response.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `export_${exportJob.job_id}.${exportJob.format}`;
                document.body.appendChild(a);
                a.click();
                window.URL.revokeObjectURL(url);
                document.body.removeChild(a);
                toast.success('Download started');
            } else {
                throw new Error('Download failed');
            }
        } catch (error) {
            console.error('Download failed:', error);
            toast.error('Failed to download export');
        }
    };

    const downloadLicenseManifest = (exportJob: ExportJob) => {
        const manifest: LicenseManifest = {
            job_id: exportJob.job_id,
            asset_id: exportJob.asset_id,
            platform: exportJob.platform,
            format: exportJob.format,
            quality: exportJob.quality,
            created_at: exportJob.created_at,
            expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours
            file_size: exportJob.file_size || 0,
            duration: exportJob.duration || 0,
            license_terms: 'Creative Commons Attribution 4.0 International',
            usage_rights: ['Personal Use', 'Commercial Use', 'Modification'],
            attribution_required: true,
            commercial_use: true,
            modifications_allowed: true,
            distribution_terms: 'Allowed with attribution'
        };

        const manifestBlob = new Blob([JSON.stringify(manifest, null, 2)], {
            type: 'application/json'
        });
        const url = window.URL.createObjectURL(manifestBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `license_manifest_${exportJob.job_id}.json`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        toast.success('License manifest downloaded');
    };

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'completed':
                return <CheckCircleIcon className="w-5 h-5 text-green-600" />;
            case 'processing':
                return <ClockIcon className="w-5 h-5 text-blue-600" />;
            case 'failed':
                return <XCircleIcon className="w-5 h-5 text-red-600" />;
            default:
                return <ClockIcon className="w-5 h-5 text-gray-600" />;
        }
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'completed':
                return 'bg-green-100 text-green-800';
            case 'processing':
                return 'bg-blue-100 text-blue-800';
            case 'failed':
                return 'bg-red-100 text-red-800';
            default:
                return 'bg-gray-100 text-gray-800';
        }
    };

    const formatFileSize = (bytes: number) => {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    const formatDuration = (seconds: number) => {
        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = Math.floor(seconds % 60);
        return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
    };

    const formatDate = (dateString: string) => {
        return new Date(dateString).toLocaleString();
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Download Center</h1>
                    <p className="text-gray-600">Manage and download your video exports</p>
                </div>
                <div className="flex items-center space-x-2">
                    <span className="text-sm text-gray-500">
                        {filteredExports.length} of {exports.length} exports
                    </span>
                </div>
            </div>

            {/* Filters and Search */}
            <div className="bg-white p-4 rounded-lg border border-gray-200">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    {/* Search */}
                    <div className="relative">
                        <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                            type="text"
                            placeholder="Search exports..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>

                    {/* Status Filter */}
                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                        <option value="all">All Status</option>
                        <option value="completed">Completed</option>
                        <option value="processing">Processing</option>
                        <option value="failed">Failed</option>
                    </select>

                    {/* Platform Filter */}
                    <select
                        value={platformFilter}
                        onChange={(e) => setPlatformFilter(e.target.value)}
                        className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                        <option value="all">All Platforms</option>
                        <option value="tiktok">TikTok</option>
                        <option value="instagram">Instagram</option>
                        <option value="youtube">YouTube</option>
                        <option value="twitter">Twitter</option>
                    </select>

                    {/* Sort */}
                    <select
                        value={`${sortBy}-${sortOrder}`}
                        onChange={(e) => {
                            const [field, order] = e.target.value.split('-');
                            setSortBy(field);
                            setSortOrder(order as 'asc' | 'desc');
                        }}
                        className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                        <option value="created_at-desc">Newest First</option>
                        <option value="created_at-asc">Oldest First</option>
                        <option value="status-asc">Status A-Z</option>
                        <option value="platform-asc">Platform A-Z</option>
                        <option value="file_size-desc">Largest First</option>
                    </select>
                </div>
            </div>

            {/* Exports List */}
            <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                {filteredExports.length === 0 ? (
                    <div className="text-center py-12">
                        <ExclamationTriangleIcon className="mx-auto h-12 w-12 text-gray-400" />
                        <h3 className="mt-2 text-sm font-medium text-gray-900">No exports found</h3>
                        <p className="mt-1 text-sm text-gray-500">
                            {searchTerm || statusFilter !== 'all' || platformFilter !== 'all'
                                ? 'Try adjusting your filters'
                                : 'No exports have been created yet'}
                        </p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-200">
                            <thead className="bg-gray-50">
                                <tr>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                        Export
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                        Platform
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                        Status
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                        Size
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                        Created
                                    </th>
                                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                                        Actions
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-200">
                                {filteredExports.map((exportJob) => (
                                    <tr key={exportJob.job_id} className="hover:bg-gray-50">
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <div>
                                                <div className="text-sm font-medium text-gray-900">
                                                    {exportJob.job_id}
                                                </div>
                                                <div className="text-sm text-gray-500">
                                                    {exportJob.format.toUpperCase()} • {exportJob.quality}
                                                </div>
                                                {exportJob.duration && (
                                                    <div className="text-sm text-gray-500">
                                                        {formatDuration(exportJob.duration)}
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <div className="text-sm text-gray-900 capitalize">
                                                {exportJob.platform}
                                            </div>
                                            {exportJob.metadata?.resolution && (
                                                <div className="text-sm text-gray-500">
                                                    {exportJob.metadata.resolution}
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <div className="flex items-center">
                                                {getStatusIcon(exportJob.status)}
                                                <span className={`ml-2 inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getStatusColor(exportJob.status)}`}>
                                                    {exportJob.status}
                                                </span>
                                            </div>
                                            {exportJob.status === 'processing' && (
                                                <div className="mt-1">
                                                    <div className="w-full bg-gray-200 rounded-full h-2">
                                                        <div
                                                            className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                                                            style={{ width: `${exportJob.progress}%` }}
                                                        ></div>
                                                    </div>
                                                    <div className="text-xs text-gray-500 mt-1">
                                                        {Math.round(exportJob.progress)}%
                                                    </div>
                                                </div>
                                            )}
                                            {exportJob.status === 'failed' && exportJob.error_message && (
                                                <div className="text-xs text-red-600 mt-1">
                                                    {exportJob.error_message}
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                            {exportJob.file_size ? formatFileSize(exportJob.file_size) : '-'}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                            {formatDate(exportJob.created_at)}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                                            <div className="flex items-center justify-end space-x-2">
                                                {exportJob.status === 'completed' && exportJob.download_url && (
                                                    <button
                                                        onClick={() => downloadExport(exportJob)}
                                                        className="flex items-center text-blue-600 hover:text-blue-900"
                                                    >
                                                        <ArrowDownTrayIcon className="w-4 h-4 mr-1" />
                                                        Download
                                                    </button>
                                                )}
                                                {exportJob.status === 'completed' && (
                                                    <button
                                                        onClick={() => downloadLicenseManifest(exportJob)}
                                                        className="flex items-center text-gray-600 hover:text-gray-900"
                                                    >
                                                        <DocumentTextIcon className="w-4 h-4 mr-1" />
                                                        License
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
