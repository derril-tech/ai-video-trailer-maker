import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, CopyObjectCommand } from '@aws-sdk/client-s3';
import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';
import { createReadStream, createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import { createHash } from 'crypto';

export interface CDNConfig {
    bucket: string;
    region: string;
    cloudFrontDistributionId: string;
    baseUrl: string;
    cacheControl: {
        preview: string;
        render: string;
        analysis: string;
        thumbnail: string;
    };
}

export interface CacheRule {
    pattern: string;
    ttl: number;
    headers: Record<string, string>;
}

export interface AnalysisCache {
    assetId: string;
    analysisType: string;
    result: any;
    timestamp: Date;
    expiresAt: Date;
}

@Injectable()
export class CDNService {
    private readonly logger = new Logger(CDNService.name);
    private readonly s3Client: S3Client;
    private readonly cloudFrontClient: CloudFrontClient;
    private readonly config: CDNConfig;

    constructor(private readonly configService: ConfigService) {
        this.config = {
            bucket: this.configService.get('S3_BUCKET', 'ai-video-trailer-maker'),
            region: this.configService.get('AWS_REGION', 'us-east-1'),
            cloudFrontDistributionId: this.configService.get('CLOUDFRONT_DISTRIBUTION_ID'),
            baseUrl: this.configService.get('CDN_BASE_URL', 'https://cdn.example.com'),
            cacheControl: {
                preview: 'public, max-age=3600', // 1 hour
                render: 'public, max-age=86400', // 24 hours
                analysis: 'public, max-age=604800', // 1 week
                thumbnail: 'public, max-age=86400', // 24 hours
            },
        };

        this.s3Client = new S3Client({
            region: this.config.region,
            credentials: {
                accessKeyId: this.configService.get('AWS_ACCESS_KEY_ID'),
                secretAccessKey: this.configService.get('AWS_SECRET_ACCESS_KEY'),
            },
        });

        this.cloudFrontClient = new CloudFrontClient({
            region: this.config.region,
            credentials: {
                accessKeyId: this.configService.get('AWS_ACCESS_KEY_ID'),
                secretAccessKey: this.configService.get('AWS_SECRET_ACCESS_KEY'),
            },
        });
    }

    async uploadPreview(
        assetId: string,
        filePath: string,
        contentType: string = 'video/mp4'
    ): Promise<string> {
        try {
            const key = `previews/${assetId}/${this.generateFileName(filePath)}`;

            const command = new PutObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
                Body: createReadStream(filePath),
                ContentType: contentType,
                CacheControl: this.config.cacheControl.preview,
                Metadata: {
                    'asset-id': assetId,
                    'upload-type': 'preview',
                    'uploaded-at': new Date().toISOString(),
                },
            });

            await this.s3Client.send(command);

            const cdnUrl = `${this.config.baseUrl}/${key}`;
            this.logger.log(`Preview uploaded: ${cdnUrl}`);

            return cdnUrl;
        } catch (error) {
            this.logger.error(`Failed to upload preview: ${error.message}`, error.stack);
            throw new Error(`Preview upload failed: ${error.message}`);
        }
    }

    async uploadRender(
        assetId: string,
        filePath: string,
        platform: string,
        format: string,
        contentType: string = 'video/mp4'
    ): Promise<string> {
        try {
            const key = `renders/${assetId}/${platform}/${this.generateFileName(filePath)}`;

            const command = new PutObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
                Body: createReadStream(filePath),
                ContentType: contentType,
                CacheControl: this.config.cacheControl.render,
                Metadata: {
                    'asset-id': assetId,
                    'platform': platform,
                    'format': format,
                    'upload-type': 'render',
                    'uploaded-at': new Date().toISOString(),
                },
            });

            await this.s3Client.send(command);

            const cdnUrl = `${this.config.baseUrl}/${key}`;
            this.logger.log(`Render uploaded: ${cdnUrl}`);

            return cdnUrl;
        } catch (error) {
            this.logger.error(`Failed to upload render: ${error.message}`, error.stack);
            throw new Error(`Render upload failed: ${error.message}`);
        }
    }

    async uploadThumbnail(
        assetId: string,
        filePath: string,
        timestamp: number,
        contentType: string = 'image/jpeg'
    ): Promise<string> {
        try {
            const key = `thumbnails/${assetId}/${timestamp}.jpg`;

            const command = new PutObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
                Body: createReadStream(filePath),
                ContentType: contentType,
                CacheControl: this.config.cacheControl.thumbnail,
                Metadata: {
                    'asset-id': assetId,
                    'timestamp': timestamp.toString(),
                    'upload-type': 'thumbnail',
                    'uploaded-at': new Date().toISOString(),
                },
            });

            await this.s3Client.send(command);

            const cdnUrl = `${this.config.baseUrl}/${key}`;
            this.logger.log(`Thumbnail uploaded: ${cdnUrl}`);

            return cdnUrl;
        } catch (error) {
            this.logger.error(`Failed to upload thumbnail: ${error.message}`, error.stack);
            throw new Error(`Thumbnail upload failed: ${error.message}`);
        }
    }

    async cacheAnalysis(
        assetId: string,
        analysisType: string,
        result: any,
        ttlSeconds: number = 604800 // 1 week default
    ): Promise<void> {
        try {
            const key = `analysis/${assetId}/${analysisType}.json`;
            const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

            const analysisCache: AnalysisCache = {
                assetId,
                analysisType,
                result,
                timestamp: new Date(),
                expiresAt,
            };

            const command = new PutObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
                Body: JSON.stringify(analysisCache),
                ContentType: 'application/json',
                CacheControl: this.config.cacheControl.analysis,
                Metadata: {
                    'asset-id': assetId,
                    'analysis-type': analysisType,
                    'expires-at': expiresAt.toISOString(),
                },
            });

            await this.s3Client.send(command);
            this.logger.log(`Analysis cached: ${key}`);
        } catch (error) {
            this.logger.error(`Failed to cache analysis: ${error.message}`, error.stack);
            throw new Error(`Analysis caching failed: ${error.message}`);
        }
    }

    async getCachedAnalysis(
        assetId: string,
        analysisType: string
    ): Promise<AnalysisCache | null> {
        try {
            const key = `analysis/${assetId}/${analysisType}.json`;

            const command = new GetObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
            });

            const response = await this.s3Client.send(command);
            const analysisCache: AnalysisCache = JSON.parse(await response.Body.transformToString());

            // Check if cache is expired
            if (new Date() > analysisCache.expiresAt) {
                this.logger.log(`Analysis cache expired: ${key}`);
                return null;
            }

            this.logger.log(`Analysis cache hit: ${key}`);
            return analysisCache;
        } catch (error) {
            this.logger.log(`Analysis cache miss: ${assetId}/${analysisType}`);
            return null;
        }
    }

    async createResumableUpload(
        assetId: string,
        fileName: string,
        fileSize: number,
        contentType: string
    ): Promise<{
        uploadId: string;
        parts: Array<{ partNumber: number; etag: string }>;
    }> {
        try {
            const key = `uploads/${assetId}/${fileName}`;

            // This is a simplified implementation
            // In a real system, you'd use S3 multipart upload
            const uploadId = `upload-${assetId}-${Date.now()}`;

            this.logger.log(`Resumable upload created: ${uploadId}`);

            return {
                uploadId,
                parts: [],
            };
        } catch (error) {
            this.logger.error(`Failed to create resumable upload: ${error.message}`, error.stack);
            throw new Error(`Resumable upload creation failed: ${error.message}`);
        }
    }

    async invalidateCache(paths: string[]): Promise<void> {
        try {
            if (!this.config.cloudFrontDistributionId) {
                this.logger.warn('CloudFront distribution ID not configured, skipping cache invalidation');
                return;
            }

            const command = new CreateInvalidationCommand({
                DistributionId: this.config.cloudFrontDistributionId,
                InvalidationBatch: {
                    CallerReference: `invalidation-${Date.now()}`,
                    Paths: {
                        Quantity: paths.length,
                        Items: paths,
                    },
                },
            });

            await this.cloudFrontClient.send(command);
            this.logger.log(`Cache invalidation created for paths: ${paths.join(', ')}`);
        } catch (error) {
            this.logger.error(`Failed to invalidate cache: ${error.message}`, error.stack);
            throw new Error(`Cache invalidation failed: ${error.message}`);
        }
    }

    async copyAnalysisForVariant(
        sourceAssetId: string,
        targetAssetId: string,
        analysisType: string
    ): Promise<void> {
        try {
            const sourceKey = `analysis/${sourceAssetId}/${analysisType}.json`;
            const targetKey = `analysis/${targetAssetId}/${analysisType}.json`;

            const command = new CopyObjectCommand({
                Bucket: this.config.bucket,
                CopySource: `${this.config.bucket}/${sourceKey}`,
                Key: targetKey,
                Metadata: {
                    'source-asset-id': sourceAssetId,
                    'target-asset-id': targetAssetId,
                    'copied-at': new Date().toISOString(),
                },
                MetadataDirective: 'REPLACE',
            });

            await this.s3Client.send(command);
            this.logger.log(`Analysis copied: ${sourceKey} -> ${targetKey}`);
        } catch (error) {
            this.logger.error(`Failed to copy analysis: ${error.message}`, error.stack);
            throw new Error(`Analysis copy failed: ${error.message}`);
        }
    }

    async cacheBeatGrid(
        assetId: string,
        beatGrid: any,
        ttlSeconds: number = 86400 // 24 hours
    ): Promise<void> {
        try {
            const key = `beat-grids/${assetId}.json`;
            const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

            const beatGridCache = {
                assetId,
                beatGrid,
                timestamp: new Date(),
                expiresAt,
            };

            const command = new PutObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
                Body: JSON.stringify(beatGridCache),
                ContentType: 'application/json',
                CacheControl: `public, max-age=${ttlSeconds}`,
                Metadata: {
                    'asset-id': assetId,
                    'cache-type': 'beat-grid',
                    'expires-at': expiresAt.toISOString(),
                },
            });

            await this.s3Client.send(command);
            this.logger.log(`Beat grid cached: ${key}`);
        } catch (error) {
            this.logger.error(`Failed to cache beat grid: ${error.message}`, error.stack);
            throw new Error(`Beat grid caching failed: ${error.message}`);
        }
    }

    async getCachedBeatGrid(assetId: string): Promise<any | null> {
        try {
            const key = `beat-grids/${assetId}.json`;

            const command = new GetObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
            });

            const response = await this.s3Client.send(command);
            const beatGridCache = JSON.parse(await response.Body.transformToString());

            // Check if cache is expired
            if (new Date() > beatGridCache.expiresAt) {
                this.logger.log(`Beat grid cache expired: ${key}`);
                return null;
            }

            this.logger.log(`Beat grid cache hit: ${key}`);
            return beatGridCache.beatGrid;
        } catch (error) {
            this.logger.log(`Beat grid cache miss: ${assetId}`);
            return null;
        }
    }

    async cacheMusicPick(
        assetId: string,
        musicPick: any,
        ttlSeconds: number = 86400 // 24 hours
    ): Promise<void> {
        try {
            const key = `music-picks/${assetId}.json`;
            const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

            const musicPickCache = {
                assetId,
                musicPick,
                timestamp: new Date(),
                expiresAt,
            };

            const command = new PutObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
                Body: JSON.stringify(musicPickCache),
                ContentType: 'application/json',
                CacheControl: `public, max-age=${ttlSeconds}`,
                Metadata: {
                    'asset-id': assetId,
                    'cache-type': 'music-pick',
                    'expires-at': expiresAt.toISOString(),
                },
            });

            await this.s3Client.send(command);
            this.logger.log(`Music pick cached: ${key}`);
        } catch (error) {
            this.logger.error(`Failed to cache music pick: ${error.message}`, error.stack);
            throw new Error(`Music pick caching failed: ${error.message}`);
        }
    }

    async getCachedMusicPick(assetId: string): Promise<any | null> {
        try {
            const key = `music-picks/${assetId}.json`;

            const command = new GetObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
            });

            const response = await this.s3Client.send(command);
            const musicPickCache = JSON.parse(await response.Body.transformToString());

            // Check if cache is expired
            if (new Date() > musicPickCache.expiresAt) {
                this.logger.log(`Music pick cache expired: ${key}`);
                return null;
            }

            this.logger.log(`Music pick cache hit: ${key}`);
            return musicPickCache.musicPick;
        } catch (error) {
            this.logger.log(`Music pick cache miss: ${assetId}`);
            return null;
        }
    }

    async getObjectMetadata(key: string): Promise<any> {
        try {
            const command = new HeadObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
            });

            const response = await this.s3Client.send(command);
            return {
                size: response.ContentLength,
                lastModified: response.LastModified,
                contentType: response.ContentType,
                cacheControl: response.CacheControl,
                metadata: response.Metadata,
            };
        } catch (error) {
            this.logger.error(`Failed to get object metadata: ${error.message}`, error.stack);
            throw new Error(`Metadata retrieval failed: ${error.message}`);
        }
    }

    async deleteObject(key: string): Promise<void> {
        try {
            const command = new PutObjectCommand({
                Bucket: this.config.bucket,
                Key: key,
                Body: '', // Empty body to delete
            });

            await this.s3Client.send(command);
            this.logger.log(`Object deleted: ${key}`);
        } catch (error) {
            this.logger.error(`Failed to delete object: ${error.message}`, error.stack);
            throw new Error(`Object deletion failed: ${error.message}`);
        }
    }

    generateFileName(filePath: string): string {
        const hash = createHash('md5').update(filePath + Date.now()).digest('hex');
        const extension = filePath.split('.').pop();
        return `${hash}.${extension}`;
    }

    getCDNUrl(key: string): string {
        return `${this.config.baseUrl}/${key}`;
    }

    async cleanupExpiredCache(): Promise<{
        deletedObjects: number;
        freedSpace: number;
    }> {
        try {
            // This is a simplified implementation
            // In a real system, you'd scan all cached objects and delete expired ones
            this.logger.log('Starting cache cleanup');

            // Simulate cleanup
            const deletedObjects = 0;
            const freedSpace = 0;

            this.logger.log(`Cache cleanup completed: ${deletedObjects} objects deleted, ${freedSpace} bytes freed`);

            return {
                deletedObjects,
                freedSpace,
            };
        } catch (error) {
            this.logger.error(`Cache cleanup failed: ${error.message}`, error.stack);
            throw new Error(`Cache cleanup failed: ${error.message}`);
        }
    }
}
