import { Injectable, CanActivate, ExecutionContext, BadRequestException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BrandKit } from '../../entities/brand-kit.entity';
import { Workspace } from '../../entities/workspace.entity';
import { Asset } from '../../entities/asset.entity';

export interface BrandKitValidationOptions {
    validateColors?: boolean;
    validateFonts?: boolean;
    validateLogos?: boolean;
    checkUsage?: boolean;
    validatePermissions?: boolean;
}

@Injectable()
export class BrandKitGuard implements CanActivate {
    constructor(
        private reflector: Reflector,
        @InjectRepository(BrandKit)
        private brandKitRepository: Repository<BrandKit>,
        @InjectRepository(Workspace)
        private workspaceRepository: Repository<Workspace>,
        @InjectRepository(Asset)
        private assetRepository: Repository<Asset>
    ) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const options = this.reflector.get<BrandKitValidationOptions>('brandKitValidation', context.getHandler()) || {};

        const { body, params, user } = request;
        const workspaceId = user?.workspaceId;
        const brandKitId = params?.id || body?.brandKitId;

        if (!workspaceId) {
            throw new BadRequestException('Workspace ID required');
        }

        // Get workspace settings
        const workspace = await this.workspaceRepository.findOne({
            where: { id: workspaceId },
            select: ['id', 'brandKitSettings', 'permissions']
        });

        if (!workspace) {
            throw new BadRequestException('Workspace not found');
        }

        const brandKitSettings = workspace.brandKitSettings || {};

        // Validate brand kit data
        if (body.brandKit) {
            await this.validateBrandKit(body.brandKit, options, brandKitSettings);
        }

        // Validate brand kit usage if checking usage
        if (options.checkUsage && brandKitId) {
            await this.validateBrandKitUsage(brandKitId, workspaceId);
        }

        // Validate permissions if checking permissions
        if (options.validatePermissions && brandKitId) {
            await this.validateBrandKitPermissions(brandKitId, workspaceId, user);
        }

        return true;
    }

    private async validateBrandKit(
        brandKit: any,
        options: BrandKitValidationOptions,
        brandKitSettings: any
    ): Promise<void> {
        // Validate basic structure
        if (!brandKit.name || brandKit.name.trim().length === 0) {
            throw new BadRequestException('Brand kit must have a name');
        }

        if (brandKit.name.length > 100) {
            throw new BadRequestException('Brand kit name must be less than 100 characters');
        }

        // Validate colors if enabled
        if (options.validateColors !== false && brandKitSettings.validateColors !== false) {
            await this.validateColors(brandKit.colors || []);
        }

        // Validate fonts if enabled
        if (options.validateFonts !== false && brandKitSettings.validateFonts !== false) {
            await this.validateFonts(brandKit.fonts || []);
        }

        // Validate logos if enabled
        if (options.validateLogos !== false && brandKitSettings.validateLogos !== false) {
            await this.validateLogos(brandKit.logos || []);
        }
    }

    private async validateColors(colors: any[]): Promise<void> {
        const errors = [];

        // Check color count limits
        if (colors.length > 20) {
            errors.push('Maximum 20 colors allowed per brand kit');
        }

        for (const color of colors) {
            // Validate color structure
            if (!color.name || color.name.trim().length === 0) {
                errors.push('All colors must have a name');
                continue;
            }

            if (color.name.length > 50) {
                errors.push(`Color name "${color.name}" must be less than 50 characters`);
            }

            // Validate hex color format
            if (!color.hex || !this.isValidHexColor(color.hex)) {
                errors.push(`Invalid hex color format for "${color.name}"`);
            }

            // Validate usage type
            const validUsageTypes = ['primary', 'secondary', 'accent', 'text', 'background'];
            if (color.usage && !validUsageTypes.includes(color.usage)) {
                errors.push(`Invalid usage type "${color.usage}" for color "${color.name}"`);
            }

            // Check for duplicate names
            const duplicateNames = colors.filter(c => c.name === color.name);
            if (duplicateNames.length > 1) {
                errors.push(`Duplicate color name "${color.name}"`);
            }
        }

        if (errors.length > 0) {
            throw new BadRequestException({
                message: 'Color validation failed',
                errors
            });
        }
    }

    private async validateFonts(fonts: any[]): Promise<void> {
        const errors = [];

        // Check font count limits
        if (fonts.length > 10) {
            errors.push('Maximum 10 fonts allowed per brand kit');
        }

        const validFontFamilies = [
            'Arial', 'Helvetica', 'Times New Roman', 'Georgia', 'Verdana',
            'Roboto', 'Open Sans', 'Lato', 'Montserrat', 'Poppins',
            'Inter', 'Source Sans Pro', 'Ubuntu', 'Noto Sans', 'Oswald'
        ];

        const validFontWeights = ['300', '400', '500', '600', '700', 'normal', 'bold'];
        const validUsageTypes = ['heading', 'body', 'caption', 'logo'];

        for (const font of fonts) {
            // Validate font structure
            if (!font.name || font.name.trim().length === 0) {
                errors.push('All fonts must have a name');
                continue;
            }

            if (font.name.length > 50) {
                errors.push(`Font name "${font.name}" must be less than 50 characters`);
            }

            // Validate font family
            if (!font.family || !validFontFamilies.includes(font.family)) {
                errors.push(`Invalid font family "${font.family}" for font "${font.name}"`);
            }

            // Validate font weight
            if (font.weight && !validFontWeights.includes(font.weight)) {
                errors.push(`Invalid font weight "${font.weight}" for font "${font.name}"`);
            }

            // Validate usage type
            if (font.usage && !validUsageTypes.includes(font.usage)) {
                errors.push(`Invalid usage type "${font.usage}" for font "${font.name}"`);
            }

            // Check for duplicate names
            const duplicateNames = fonts.filter(f => f.name === font.name);
            if (duplicateNames.length > 1) {
                errors.push(`Duplicate font name "${font.name}"`);
            }
        }

        if (errors.length > 0) {
            throw new BadRequestException({
                message: 'Font validation failed',
                errors
            });
        }
    }

    private async validateLogos(logos: any[]): Promise<void> {
        const errors = [];

        // Check logo count limits
        if (logos.length > 5) {
            errors.push('Maximum 5 logos allowed per brand kit');
        }

        for (const logo of logos) {
            // Validate logo structure
            if (!logo.name || logo.name.trim().length === 0) {
                errors.push('All logos must have a name');
                continue;
            }

            if (logo.name.length > 50) {
                errors.push(`Logo name "${logo.name}" must be less than 50 characters`);
            }

            // Validate logo URL
            if (!logo.url || !this.isValidImageUrl(logo.url)) {
                errors.push(`Invalid logo URL for "${logo.name}"`);
            }

            // Validate position
            if (logo.position) {
                const { x, y, width, height } = logo.position;

                if (typeof x !== 'number' || x < 0 || x > 100) {
                    errors.push(`Invalid X position for logo "${logo.name}"`);
                }

                if (typeof y !== 'number' || y < 0 || y > 100) {
                    errors.push(`Invalid Y position for logo "${logo.name}"`);
                }

                if (typeof width !== 'number' || width <= 0 || width > 500) {
                    errors.push(`Invalid width for logo "${logo.name}"`);
                }

                if (typeof height !== 'number' || height <= 0 || height > 500) {
                    errors.push(`Invalid height for logo "${logo.name}"`);
                }
            }

            // Validate opacity
            if (logo.opacity !== undefined) {
                if (typeof logo.opacity !== 'number' || logo.opacity < 0 || logo.opacity > 1) {
                    errors.push(`Invalid opacity for logo "${logo.name}"`);
                }
            }

            // Check for duplicate names
            const duplicateNames = logos.filter(l => l.name === logo.name);
            if (duplicateNames.length > 1) {
                errors.push(`Duplicate logo name "${logo.name}"`);
            }
        }

        if (errors.length > 0) {
            throw new BadRequestException({
                message: 'Logo validation failed',
                errors
            });
        }
    }

    private async validateBrandKitUsage(brandKitId: string, workspaceId: string): Promise<void> {
        // Check if brand kit is being used in any assets
        const assetsUsingBrandKit = await this.assetRepository.count({
            where: {
                workspaceId,
                brandKitId
            }
        });

        if (assetsUsingBrandKit > 0) {
            throw new BadRequestException({
                message: 'Cannot delete brand kit that is in use',
                assetsCount: assetsUsingBrandKit,
                suggestion: 'Remove brand kit from all assets before deleting'
            });
        }
    }

    private async validateBrandKitPermissions(brandKitId: string, workspaceId: string, user: any): Promise<void> {
        // Check if user has permission to access this brand kit
        const brandKit = await this.brandKitRepository.findOne({
            where: { id: brandKitId },
            select: ['id', 'workspaceId', 'createdBy', 'isPublic']
        });

        if (!brandKit) {
            throw new BadRequestException('Brand kit not found');
        }

        // Check workspace ownership
        if (brandKit.workspaceId !== workspaceId) {
            throw new BadRequestException('Access denied: Brand kit belongs to different workspace');
        }

        // Check if user has admin permissions or is the creator
        const isAdmin = user.roles?.includes('admin');
        const isCreator = brandKit.createdBy === user.id;
        const isPublic = brandKit.isPublic;

        if (!isAdmin && !isCreator && !isPublic) {
            throw new BadRequestException('Access denied: Insufficient permissions');
        }
    }

    private isValidHexColor(hex: string): boolean {
        const hexRegex = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;
        return hexRegex.test(hex);
    }

    private isValidImageUrl(url: string): boolean {
        try {
            const urlObj = new URL(url);
            const validProtocols = ['http:', 'https:'];
            const validExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp'];

            if (!validProtocols.includes(urlObj.protocol)) {
                return false;
            }

            const pathname = urlObj.pathname.toLowerCase();
            return validExtensions.some(ext => pathname.endsWith(ext));
        } catch {
            return false;
        }
    }
}

// Decorator for applying brand kit validation
export const BrandKitValidation = (options: BrandKitValidationOptions = {}) => {
    return (target: any, propertyKey: string, descriptor: PropertyDescriptor) => {
        Reflect.defineMetadata('brandKitValidation', options, descriptor.value);
        return descriptor;
    };
};

// Specific decorators for common validation patterns
export const ValidateBrandKitColors = () => BrandKitValidation({ validateColors: true });
export const ValidateBrandKitFonts = () => BrandKitValidation({ validateFonts: true });
export const ValidateBrandKitLogos = () => BrandKitValidation({ validateLogos: true });
export const CheckBrandKitUsage = () => BrandKitValidation({ checkUsage: true });
export const ValidateBrandKitPermissions = () => BrandKitValidation({ validatePermissions: true });
export const FullBrandKitValidation = () => BrandKitValidation({
    validateColors: true,
    validateFonts: true,
    validateLogos: true,
    checkUsage: true,
    validatePermissions: true
});
