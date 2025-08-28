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
import { Timeline } from './timeline.entity';
import { Render } from './render.entity';

export enum ProjectStatus {
    DRAFT = 'draft',
    IN_PROGRESS = 'in_progress',
    COMPLETED = 'completed',
    ARCHIVED = 'archived',
}

@Entity('projects')
@Index(['workspaceId', 'status'])
@Index(['userId', 'createdAt'])
export class Project {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ length: 255 })
    name: string;

    @Column({ nullable: true })
    description?: string;

    @Column({ nullable: true })
    thumbnailUrl?: string;

    @Column({
        type: 'enum',
        enum: ProjectStatus,
        default: ProjectStatus.DRAFT,
    })
    status: ProjectStatus;

    @Column({ type: 'jsonb', nullable: true })
    settings?: {
        targetDuration?: number;
        targetAspectRatio?: string;
        targetPlatform?: string;
        musicPreference?: string;
        stylePreference?: string;
    };

    @Column({ type: 'jsonb', nullable: true })
    metadata?: {
        sourceDuration?: number;
        sourceAspectRatio?: string;
        sourceResolution?: string;
        estimatedRenderTime?: number;
    };

    @Column({ type: 'timestamp', nullable: true })
    completedAt?: Date;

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

    @OneToMany(() => Timeline, (timeline) => timeline.project)
    timelines: Timeline[];

    @OneToMany(() => Render, (render) => render.project)
    renders: Render[];

    // Computed properties
    get isCompleted(): boolean {
        return this.status === ProjectStatus.COMPLETED;
    }

    get isArchived(): boolean {
        return this.status === ProjectStatus.ARCHIVED;
    }

    get canEdit(): boolean {
        return this.status !== ProjectStatus.ARCHIVED;
    }
}
