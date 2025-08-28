import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany,
    ManyToMany,
    JoinTable,
    Index,
} from 'typeorm';

import { User } from './user.entity';
import { Workspace } from './workspace.entity';

export enum OrganizationPlan {
    FREE = 'free',
    PRO = 'pro',
    ENTERPRISE = 'enterprise',
}

@Entity('organizations')
@Index(['slug'], { unique: true })
export class Organization {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ length: 255 })
    name: string;

    @Column({ length: 100, unique: true })
    slug: string;

    @Column({ nullable: true })
    description?: string;

    @Column({ nullable: true })
    logoUrl?: string;

    @Column({ nullable: true })
    websiteUrl?: string;

    @Column({
        type: 'enum',
        enum: OrganizationPlan,
        default: OrganizationPlan.FREE,
    })
    plan: OrganizationPlan;

    @Column({ default: true })
    isActive: boolean;

    @Column({ type: 'jsonb', nullable: true })
    settings?: Record<string, any>;

    @Column({ type: 'jsonb', nullable: true })
    limits?: {
        maxProjects?: number;
        maxStorageGB?: number;
        maxTeamMembers?: number;
        maxVideoDuration?: number;
    };

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;

    // Relations
    @ManyToMany(() => User)
    @JoinTable({
        name: 'user_organizations',
        joinColumn: { name: 'organizationId', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'userId', referencedColumnName: 'id' },
    })
    users: User[];

    @OneToMany(() => Workspace, (workspace) => workspace.organization)
    workspaces: Workspace[];
}
