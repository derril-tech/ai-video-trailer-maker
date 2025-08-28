import { Injectable, CanActivate, ExecutionContext, BadRequestException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Caption } from '../../entities/caption.entity';
import { Asset } from '../../entities/asset.entity';
import { Workspace } from '../../entities/workspace.entity';

export interface CaptionValidationOptions {
    checkCollisions?: boolean;
    validateSafeZones?: boolean;
    profanityFilter?: boolean;
    nsfwFilter?: boolean;
    faceBlur?: boolean;
    logoBlur?: boolean;
}

@Injectable()
export class CaptionGuard implements CanActivate {
    constructor(
        private reflector: Reflector,
        @InjectRepository(Caption)
        private captionRepository: Repository<Caption>,
        @InjectRepository(Asset)
        private assetRepository: Repository<Asset>,
        @InjectRepository(Workspace)
        private workspaceRepository: Repository<Workspace>
    ) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const options = this.reflector.get<CaptionValidationOptions>('captionValidation', context.getHandler()) || {};

        const { body, user } = request;
        const workspaceId = user?.workspaceId;

        if (!workspaceId) {
            throw new BadRequestException('Workspace ID required');
        }

        // Get workspace settings
        const workspace = await this.workspaceRepository.findOne({
            where: { id: workspaceId },
            select: ['id', 'captionSettings', 'moderationSettings']
        });

        if (!workspace) {
            throw new BadRequestException('Workspace not found');
        }

        const captionSettings = workspace.captionSettings || {};
        const moderationSettings = workspace.moderationSettings || {};

        // Validate caption data
        if (body.captions) {
            for (const caption of body.captions) {
                await this.validateCaption(caption, options, captionSettings, moderationSettings);
            }
        }

        return true;
    }

    private async validateCaption(
        caption: any,
        options: CaptionValidationOptions,
        captionSettings: any,
        moderationSettings: any
    ): Promise<void> {
        // Check for required fields
        if (!caption.text || !caption.startTime || !caption.endTime) {
            throw new BadRequestException('Caption must have text, startTime, and endTime');
        }

        // Validate timing
        if (caption.startTime >= caption.endTime) {
            throw new BadRequestException('Caption startTime must be before endTime');
        }

        if (caption.startTime < 0 || caption.endTime < 0) {
            throw new BadRequestException('Caption times must be positive');
        }

        // Check collisions if enabled
        if (options.checkCollisions !== false && captionSettings.checkCollisions !== false) {
            await this.checkCaptionCollisions(caption);
        }

        // Validate safe zones if enabled
        if (options.validateSafeZones !== false && captionSettings.validateSafeZones !== false) {
            await this.validateSafeZones(caption);
        }

        // Profanity filter if enabled
        if (options.profanityFilter !== false && moderationSettings.profanityFilter !== false) {
            await this.checkProfanity(caption);
        }

        // NSFW filter if enabled
        if (options.nsfwFilter !== false && moderationSettings.nsfwFilter !== false) {
            await this.checkNSFW(caption);
        }

        // Face blur if enabled
        if (options.faceBlur !== false && moderationSettings.faceBlur !== false) {
            await this.checkFaceBlur(caption);
        }

        // Logo blur if enabled
        if (options.logoBlur !== false && moderationSettings.logoBlur !== false) {
            await this.checkLogoBlur(caption);
        }
    }

    private async checkCaptionCollisions(caption: any): Promise<void> {
        // Find overlapping captions in the same time range
        const overlappingCaptions = await this.captionRepository
            .createQueryBuilder('caption')
            .where('caption.assetId = :assetId', { assetId: caption.assetId })
            .andWhere(
                '(caption.startTime < :endTime AND caption.endTime > :startTime)',
                { startTime: caption.startTime, endTime: caption.endTime }
            )
            .andWhere('caption.id != :captionId', { captionId: caption.id || 0 })
            .getMany();

        if (overlappingCaptions.length > 0) {
            const collisionDetails = overlappingCaptions.map(c => ({
                id: c.id,
                text: c.text,
                startTime: c.startTime,
                endTime: c.endTime
            }));

            throw new BadRequestException({
                message: 'Caption collision detected',
                collisions: collisionDetails
            });
        }
    }

    private async validateSafeZones(caption: any): Promise<void> {
        // Get asset safe zones
        const asset = await this.assetRepository.findOne({
            where: { id: caption.assetId },
            select: ['id', 'safeZones', 'aspectRatio']
        });

        if (!asset?.safeZones) {
            return; // No safe zones defined
        }

        const safeZones = asset.safeZones;
        const violations = [];

        // Check if caption position conflicts with safe zones
        for (const zone of safeZones) {
            if (this.captionIntersectsSafeZone(caption, zone)) {
                violations.push({
                    zoneType: zone.type,
                    zonePosition: zone.position,
                    captionPosition: caption.position
                });
            }
        }

        if (violations.length > 0) {
            throw new BadRequestException({
                message: 'Caption violates safe zones',
                violations
            });
        }
    }

    private captionIntersectsSafeZone(caption: any, safeZone: any): boolean {
        // Simplified intersection check - in real implementation, this would be more sophisticated
        const captionPos = caption.position || { x: 0, y: 0, width: 100, height: 50 };
        const zonePos = safeZone.position;

        return !(
            captionPos.x + captionPos.width < zonePos.x ||
            captionPos.x > zonePos.x + zonePos.width ||
            captionPos.y + captionPos.height < zonePos.y ||
            captionPos.y > zonePos.y + zonePos.height
        );
    }

    private async checkProfanity(caption: any): Promise<void> {
        // Profanity detection using external service or local dictionary
        const profanityWords = await this.detectProfanity(caption.text);

        if (profanityWords.length > 0) {
            throw new BadRequestException({
                message: 'Profanity detected in caption',
                profanityWords,
                suggestion: 'Consider using profanity filter or manual review'
            });
        }
    }

    private async detectProfanity(text: string): Promise<string[]> {
        // This would integrate with a profanity detection service
        // For now, using a simple example
        const profanityList = [
            'profanity1', 'profanity2', 'profanity3' // Replace with actual profanity list
        ];

        const words = text.toLowerCase().split(/\s+/);
        return words.filter(word => profanityList.includes(word));
    }

    private async checkNSFW(caption: any): Promise<void> {
        // NSFW content detection
        const nsfwScore = await this.detectNSFW(caption.text);

        if (nsfwScore > 0.7) { // Threshold for NSFW content
            throw new BadRequestException({
                message: 'NSFW content detected in caption',
                nsfwScore,
                suggestion: 'Content may require age restriction or manual review'
            });
        }
    }

    private async detectNSFW(text: string): Promise<number> {
        // This would integrate with an NSFW detection service
        // For now, returning a mock score
        const nsfwKeywords = ['nsfw1', 'nsfw2', 'nsfw3']; // Replace with actual NSFW keywords
        const words = text.toLowerCase().split(/\s+/);
        const matches = words.filter(word => nsfwKeywords.includes(word));

        return matches.length / words.length; // Simple ratio-based scoring
    }

    private async checkFaceBlur(caption: any): Promise<void> {
        // Check if caption overlaps with detected faces that should be blurred
        const asset = await this.assetRepository.findOne({
            where: { id: caption.assetId },
            select: ['id', 'faces']
        });

        if (!asset?.faces) {
            return;
        }

        const faceOverlaps = asset.faces.filter((face: any) =>
            this.captionOverlapsFace(caption, face)
        );

        if (faceOverlaps.length > 0) {
            throw new BadRequestException({
                message: 'Caption overlaps with faces that require blurring',
                faceOverlaps,
                suggestion: 'Adjust caption position or enable face blur for this content'
            });
        }
    }

    private captionOverlapsFace(caption: any, face: any): boolean {
        const captionPos = caption.position || { x: 0, y: 0, width: 100, height: 50 };
        const facePos = face.boundingBox;

        return !(
            captionPos.x + captionPos.width < facePos.x ||
            captionPos.x > facePos.x + facePos.width ||
            captionPos.y + captionPos.height < facePos.y ||
            captionPos.y > facePos.y + facePos.height
        );
    }

    private async checkLogoBlur(caption: any): Promise<void> {
        // Check if caption overlaps with detected logos that should be blurred
        const asset = await this.assetRepository.findOne({
            where: { id: caption.assetId },
            select: ['id', 'logos']
        });

        if (!asset?.logos) {
            return;
        }

        const logoOverlaps = asset.logos.filter((logo: any) =>
            this.captionOverlapsLogo(caption, logo)
        );

        if (logoOverlaps.length > 0) {
            throw new BadRequestException({
                message: 'Caption overlaps with logos that require blurring',
                logoOverlaps,
                suggestion: 'Adjust caption position or enable logo blur for this content'
            });
        }
    }

    private captionOverlapsLogo(caption: any, logo: any): boolean {
        const captionPos = caption.position || { x: 0, y: 0, width: 100, height: 50 };
        const logoPos = logo.boundingBox;

        return !(
            captionPos.x + captionPos.width < logoPos.x ||
            captionPos.x > logoPos.x + logoPos.width ||
            captionPos.y + captionPos.height < logoPos.y ||
            captionPos.y > logoPos.y + logoPos.height
        );
    }
}

// Decorator for applying caption validation
export const CaptionValidation = (options: CaptionValidationOptions = {}) => {
    return (target: any, propertyKey: string, descriptor: PropertyDescriptor) => {
        Reflect.defineMetadata('captionValidation', options, descriptor.value);
        return descriptor;
    };
};

// Specific decorators for common validation patterns
export const CheckCaptionCollisions = () => CaptionValidation({ checkCollisions: true });
export const ValidateSafeZones = () => CaptionValidation({ validateSafeZones: true });
export const ProfanityFilter = () => CaptionValidation({ profanityFilter: true });
export const NSFWFilter = () => CaptionValidation({ nsfwFilter: true });
export const FaceBlurCheck = () => CaptionValidation({ faceBlur: true });
export const LogoBlurCheck = () => CaptionValidation({ logoBlur: true });
export const FullModeration = () => CaptionValidation({
    checkCollisions: true,
    validateSafeZones: true,
    profanityFilter: true,
    nsfwFilter: true,
    faceBlur: true,
    logoBlur: true
});
