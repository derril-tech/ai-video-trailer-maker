import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    OneToMany,
    Index,
} from 'typeorm';

import { User } from './user.entity';
import { Workspace } from './workspace.entity';
import { Shot } from './shot.entity';
import { Beat } from './beat.entity';
import { Caption } from './caption.entity';
import { Face } from './face.entity';
import { Logo } from './logo.entity';

export enum AssetStatus {
    UPLOADING = 'uploading',
    PROCESSING = 'processing',
    ANALYZED = 'analyzed',
    ERROR = 'error',
}

export enum AssetType {
    VIDEO = 'video',
    AUDIO = 'audio',
    IMAGE = 'image',
}

@Entity('assets')
@Index(['workspaceId', 'status'])
@Index(['userId', 'createdAt'])
export class Asset {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ length: 255 })
    name: string;

    @Column({ length: 255 })
    originalName: string;

    @Column({ length: 100 })
    mimeType: string;

    @Column({ type: 'bigint' })
    size: number;

    @Column({ length: 255 })
    s3Key: string;

    @Column({ length: 255, nullable: true })
    proxyS3Key?: string;

    @Column({
        type: 'enum',
        enum: AssetType,
        default: AssetType.VIDEO,
    })
    type: AssetType;

    @Column({
        type: 'enum',
        enum: AssetStatus,
        default: AssetStatus.UPLOADING,
    })
    status: AssetStatus;

    // Video metadata
    @Column({ type: 'int', nullable: true })
    duration?: number; // in seconds

    @Column({ type: 'int', nullable: true })
    width?: number;

    @Column({ type: 'int', nullable: true })
    height?: number;

    @Column({ type: 'float', nullable: true })
    frameRate?: number;

    @Column({ type: 'int', nullable: true })
    bitrate?: number;

    @Column({ length: 50, nullable: true })
    codec?: string;

    @Column({ type: 'jsonb', nullable: true })
    metadata?: Record<string, any>;

    // Analysis results
    @Column({ type: 'jsonb', nullable: true })
    analysis?: {
        shots?: number;
        beats?: number;
        captions?: number;
        faces?: number;
        logos?: number;
        saliency?: number;
    };

    @Column({ type: 'timestamp', nullable: true })
    analyzedAt?: Date;

    @Column({ nullable: true })
    errorMessage?: string;

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;

    // Relations
    @ManyToOne(() => User, (user) => user.projects)
    owner: User;

    @Column()
    userId: string;

    @ManyToOne(() => Workspace, (workspace) => workspace.projects)
    workspace: Workspace;

    @Column()
    workspaceId: string;

    @OneToMany(() => Shot, (shot) => shot.asset)
    shots: Shot[];

    @OneToMany(() => Beat, (beat) => beat.asset)
    beats: Beat[];

    @OneToMany(() => Caption, (caption) => caption.asset)
    captions: Caption[];

    @OneToMany(() => Face, (face) => face.asset)
    faces: Face[];

    @OneToMany(() => Logo, (logo) => logo.asset)
    logos: Logo[];

    // Computed properties
    get isVideo(): boolean {
        return this.type === AssetType.VIDEO;
    }

    get isAudio(): boolean {
        return this.type === AssetType.AUDIO;
    }

    get isImage(): boolean {
        return this.type === AssetType.IMAGE;
    }

    get isProcessed(): boolean {
        return this.status === AssetStatus.ANALYZED;
    }

    get sizeInMB(): number {
        return this.size / (1024 * 1024);
    }

    get durationInMinutes(): number {
        return this.duration ? this.duration / 60 : 0;
    }
}
