import { IsString, IsNumber, IsOptional, IsEnum, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum AspectRatio {
    SIXTEEN_NINE = '16:9',
    NINE_SIXTEEN = '9:16',
    ONE_ONE = '1:1',
    FOUR_FIVE = '4:5',
}

export enum Platform {
    YOUTUBE = 'youtube',
    TIKTOK = 'tiktok',
    INSTAGRAM = 'instagram',
    TWITTER = 'twitter',
    FACEBOOK = 'facebook',
    LINKEDIN = 'linkedin',
}

export enum MusicPreference {
    UPBEAT = 'upbeat',
    DRAMATIC = 'dramatic',
    CALM = 'calm',
    ENERGETIC = 'energetic',
    EMOTIONAL = 'emotional',
}

export enum StylePreference {
    CINEMATIC = 'cinematic',
    MODERN = 'modern',
    VINTAGE = 'vintage',
    MINIMAL = 'minimal',
    BOLD = 'bold',
}

export class GenerateEditPlanDto {
    @ApiProperty({ description: 'Project ID' })
    @IsString()
    projectId: string;

    @ApiProperty({ description: 'Asset ID to analyze' })
    @IsString()
    assetId: string;

    @ApiProperty({ description: 'Target duration in seconds', minimum: 5, maximum: 300 })
    @IsNumber()
    @Min(5)
    @Max(300)
    targetDuration: number;

    @ApiProperty({ description: 'Target aspect ratio', enum: AspectRatio })
    @IsEnum(AspectRatio)
    targetAspectRatio: AspectRatio;

    @ApiPropertyOptional({ description: 'Target platform', enum: Platform })
    @IsOptional()
    @IsEnum(Platform)
    targetPlatform?: Platform;

    @ApiPropertyOptional({ description: 'Music preference', enum: MusicPreference })
    @IsOptional()
    @IsEnum(MusicPreference)
    musicPreference?: MusicPreference;

    @ApiPropertyOptional({ description: 'Style preference', enum: StylePreference })
    @IsOptional()
    @IsEnum(StylePreference)
    stylePreference?: StylePreference;

    @ApiPropertyOptional({ description: 'Additional options' })
    @IsOptional()
    options?: {
        includeCaptions?: boolean;
        includeGraphics?: boolean;
        autoMusicPick?: boolean;
        beatSnap?: boolean;
        pacingCurve?: 'linear' | 'exponential' | 'sine';
    };
}
