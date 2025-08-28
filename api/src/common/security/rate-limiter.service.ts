import { Injectable, Logger } from '@nestjs/common';
import { Request } from 'express';
import Redis from 'ioredis';
import { RateLimiterRedis } from 'rate-limiter-flexible';
import { ConfigService } from '@nestjs/config';

export interface RateLimitConfig {
    points: number; // Number of requests
    duration: number; // Time window in seconds
    blockDuration?: number; // Block duration in seconds
}

export interface RateLimitResult {
    remainingPoints: number;
    msBeforeNext: number;
    isBlocked: boolean;
}

@Injectable()
export class RateLimiterService {
    private readonly logger = new Logger(RateLimiterService.name);
    private readonly redis: Redis;
    private readonly rateLimiters: Map<string, RateLimiterRedis> = new Map();

    constructor(private readonly configService: ConfigService) {
        this.redis = new Redis({
            host: this.configService.get('REDIS_HOST', 'localhost'),
            port: this.configService.get('REDIS_PORT', 6379),
            password: this.configService.get('REDIS_PASSWORD'),
            db: this.configService.get('REDIS_DB', 0),
        });

        this.initializeRateLimiters();
    }

    private initializeRateLimiters(): void {
        // API rate limits
        this.createRateLimiter('api:general', {
            points: 1000, // 1000 requests
            duration: 3600, // per hour
            blockDuration: 3600, // block for 1 hour
        });

        this.createRateLimiter('api:upload', {
            points: 50, // 50 uploads
            duration: 3600, // per hour
            blockDuration: 7200, // block for 2 hours
        });

        this.createRateLimiter('api:export', {
            points: 20, // 20 exports
            duration: 3600, // per hour
            blockDuration: 3600, // block for 1 hour
        });

        // Workspace rate limits
        this.createRateLimiter('workspace:general', {
            points: 5000, // 5000 requests
            duration: 3600, // per hour
            blockDuration: 3600, // block for 1 hour
        });

        this.createRateLimiter('workspace:upload', {
            points: 100, // 100 uploads
            duration: 3600, // per hour
            blockDuration: 7200, // block for 2 hours
        });

        this.createRateLimiter('workspace:export', {
            points: 50, // 50 exports
            duration: 3600, // per hour
            blockDuration: 3600, // block for 1 hour
        });

        // IP rate limits
        this.createRateLimiter('ip:general', {
            points: 2000, // 2000 requests
            duration: 3600, // per hour
            blockDuration: 3600, // block for 1 hour
        });

        this.createRateLimiter('ip:upload', {
            points: 20, // 20 uploads
            duration: 3600, // per hour
            blockDuration: 7200, // block for 2 hours
        });
    }

    private createRateLimiter(key: string, config: RateLimitConfig): void {
        const rateLimiter = new RateLimiterRedis({
            storeClient: this.redis,
            keyPrefix: key,
            points: config.points,
            duration: config.duration,
            blockDuration: config.blockDuration,
        });

        this.rateLimiters.set(key, rateLimiter);
    }

    private getClientIP(request: Request): string {
        // Check for forwarded headers (when behind proxy/load balancer)
        const forwardedFor = request.headers['x-forwarded-for'] as string;
        if (forwardedFor) {
            return forwardedFor.split(',')[0].trim();
        }

        const realIP = request.headers['x-real-ip'] as string;
        if (realIP) {
            return realIP;
        }

        return request.ip || request.connection.remoteAddress || 'unknown';
    }

    private getWorkspaceId(request: Request): string | null {
        // Extract workspace ID from request headers, query params, or JWT token
        const workspaceId =
            request.headers['x-workspace-id'] as string ||
            request.query.workspaceId as string ||
            (request as any).user?.workspaceId;

        return workspaceId || null;
    }

    async checkRateLimit(
        request: Request,
        limitType: 'general' | 'upload' | 'export' = 'general'
    ): Promise<RateLimitResult> {
        const clientIP = this.getClientIP(request);
        const workspaceId = this.getWorkspaceId(request);

        try {
            // Check IP-based rate limit
            const ipLimiter = this.rateLimiters.get(`ip:${limitType}`);
            if (ipLimiter) {
                const ipResult = await ipLimiter.get(clientIP);

                if (ipResult.remainingPoints <= 0) {
                    this.logger.warn(`IP rate limit exceeded: ${clientIP} for ${limitType}`);
                    return {
                        remainingPoints: 0,
                        msBeforeNext: ipResult.msBeforeNext,
                        isBlocked: true,
                    };
                }
            }

            // Check workspace-based rate limit (if workspace ID is available)
            if (workspaceId) {
                const workspaceLimiter = this.rateLimiters.get(`workspace:${limitType}`);
                if (workspaceLimiter) {
                    const workspaceResult = await workspaceLimiter.get(workspaceId);

                    if (workspaceResult.remainingPoints <= 0) {
                        this.logger.warn(`Workspace rate limit exceeded: ${workspaceId} for ${limitType}`);
                        return {
                            remainingPoints: 0,
                            msBeforeNext: workspaceResult.msBeforeNext,
                            isBlocked: true,
                        };
                    }
                }
            }

            // Check general API rate limit
            const apiLimiter = this.rateLimiters.get(`api:${limitType}`);
            if (apiLimiter) {
                const apiResult = await apiLimiter.get('global');

                if (apiResult.remainingPoints <= 0) {
                    this.logger.warn(`API rate limit exceeded for ${limitType}`);
                    return {
                        remainingPoints: 0,
                        msBeforeNext: apiResult.msBeforeNext,
                        isBlocked: true,
                    };
                }
            }

            // All checks passed
            return {
                remainingPoints: 1, // At least 1 point remaining
                msBeforeNext: 0,
                isBlocked: false,
            };

        } catch (error) {
            this.logger.error(`Rate limit check failed: ${error.message}`, error.stack);
            // Allow request if rate limiting fails
            return {
                remainingPoints: 1,
                msBeforeNext: 0,
                isBlocked: false,
            };
        }
    }

    async consumeRateLimit(
        request: Request,
        limitType: 'general' | 'upload' | 'export' = 'general',
        points: number = 1
    ): Promise<RateLimitResult> {
        const clientIP = this.getClientIP(request);
        const workspaceId = this.getWorkspaceId(request);

        try {
            // Consume IP-based rate limit
            const ipLimiter = this.rateLimiters.get(`ip:${limitType}`);
            if (ipLimiter) {
                await ipLimiter.consume(clientIP, points);
            }

            // Consume workspace-based rate limit
            if (workspaceId) {
                const workspaceLimiter = this.rateLimiters.get(`workspace:${limitType}`);
                if (workspaceLimiter) {
                    await workspaceLimiter.consume(workspaceId, points);
                }
            }

            // Consume general API rate limit
            const apiLimiter = this.rateLimiters.get(`api:${limitType}`);
            if (apiLimiter) {
                await apiLimiter.consume('global', points);
            }

            return {
                remainingPoints: 1,
                msBeforeNext: 0,
                isBlocked: false,
            };

        } catch (error) {
            this.logger.error(`Rate limit consumption failed: ${error.message}`, error.stack);
            throw error;
        }
    }

    async getRateLimitInfo(
        request: Request,
        limitType: 'general' | 'upload' | 'export' = 'general'
    ): Promise<{
        ip: RateLimitResult;
        workspace?: RateLimitResult;
        api: RateLimitResult;
    }> {
        const clientIP = this.getClientIP(request);
        const workspaceId = this.getWorkspaceId(request);

        const results: any = {};

        try {
            // Get IP rate limit info
            const ipLimiter = this.rateLimiters.get(`ip:${limitType}`);
            if (ipLimiter) {
                const ipResult = await ipLimiter.get(clientIP);
                results.ip = {
                    remainingPoints: ipResult.remainingPoints,
                    msBeforeNext: ipResult.msBeforeNext,
                    isBlocked: ipResult.remainingPoints <= 0,
                };
            }

            // Get workspace rate limit info
            if (workspaceId) {
                const workspaceLimiter = this.rateLimiters.get(`workspace:${limitType}`);
                if (workspaceLimiter) {
                    const workspaceResult = await workspaceLimiter.get(workspaceId);
                    results.workspace = {
                        remainingPoints: workspaceResult.remainingPoints,
                        msBeforeNext: workspaceResult.msBeforeNext,
                        isBlocked: workspaceResult.remainingPoints <= 0,
                    };
                }
            }

            // Get API rate limit info
            const apiLimiter = this.rateLimiters.get(`api:${limitType}`);
            if (apiLimiter) {
                const apiResult = await apiLimiter.get('global');
                results.api = {
                    remainingPoints: apiResult.remainingPoints,
                    msBeforeNext: apiResult.msBeforeNext,
                    isBlocked: apiResult.remainingPoints <= 0,
                };
            }

            return results;

        } catch (error) {
            this.logger.error(`Rate limit info retrieval failed: ${error.message}`, error.stack);
            throw error;
        }
    }

    async resetRateLimit(
        identifier: string,
        limitType: 'general' | 'upload' | 'export' = 'general',
        scope: 'ip' | 'workspace' | 'api' = 'ip'
    ): Promise<void> {
        try {
            const limiter = this.rateLimiters.get(`${scope}:${limitType}`);
            if (limiter) {
                await limiter.delete(identifier);
                this.logger.log(`Rate limit reset for ${scope}:${identifier} (${limitType})`);
            }
        } catch (error) {
            this.logger.error(`Rate limit reset failed: ${error.message}`, error.stack);
            throw error;
        }
    }

    async getRateLimitStats(): Promise<{
        totalRequests: number;
        blockedRequests: number;
        activeLimits: number;
    }> {
        try {
            // This is a simplified implementation
            // In a real system, you'd want to track these metrics in Redis or a database
            return {
                totalRequests: 0,
                blockedRequests: 0,
                activeLimits: this.rateLimiters.size,
            };
        } catch (error) {
            this.logger.error(`Rate limit stats retrieval failed: ${error.message}`, error.stack);
            throw error;
        }
    }

    onModuleDestroy(): void {
        if (this.redis) {
            this.redis.disconnect();
        }
    }
}
