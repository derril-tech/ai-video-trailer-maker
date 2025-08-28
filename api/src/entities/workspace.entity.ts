import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    OneToMany,
    ManyToMany,
    JoinTable,
    Index,
} from 'typeorm';

import { Organization } from './organization.entity';
import { User } from './user.entity';
import { Project } from './project.entity';

export enum WorkspaceRole {
    OWNER = 'owner',
    ADMIN = 'admin',
    EDITOR = 'editor',
    VIEWER = 'viewer',
}

@Entity('workspaces')
@Index(['organizationId', 'slug'], { unique: true })
export class Workspace {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ length: 255 })
    name: string;

    @Column({ length: 100 })
    slug: string;

    @Column({ nullable: true })
    description?: string;

    @Column({ nullable: true })
    avatarUrl?: string;

    @Column({ default: true })
    isActive: boolean;

    @Column({ type: 'jsonb', nullable: true })
    settings?: Record<string, any>;

    @Column({ type: 'jsonb', nullable: true })
    brandKit?: {
        primaryColor?: string;
        secondaryColor?: string;
        fontFamily?: string;
        logoUrl?: string;
        watermarkUrl?: string;
    };

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;

    // Relations
    @ManyToOne(() => Organization, (organization) => organization.workspaces)
    organization: Organization;

    @Column()
    organizationId: string;

    @ManyToMany(() => User)
    @JoinTable({
        name: 'user_workspaces',
        joinColumn: { name: 'workspaceId', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'userId', referencedColumnName: 'id' },
    })
    users: User[];

    @OneToMany(() => Project, (project) => project.workspace)
    projects: Project[];
}
