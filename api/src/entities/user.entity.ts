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
import { Exclude } from 'class-transformer';

import { Organization } from './organization.entity';
import { Workspace } from './workspace.entity';
import { Project } from './project.entity';

export enum UserRole {
    ADMIN = 'admin',
    USER = 'user',
}

@Entity('users')
@Index(['email'], { unique: true })
export class User {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ length: 255 })
    email: string;

    @Column({ length: 100 })
    firstName: string;

    @Column({ length: 100 })
    lastName: string;

    @Column({ nullable: true })
    avatarUrl?: string;

    @Exclude()
    @Column()
    passwordHash: string;

    @Column({
        type: 'enum',
        enum: UserRole,
        default: UserRole.USER,
    })
    role: UserRole;

    @Column({ default: false })
    emailVerified: boolean;

    @Column({ nullable: true })
    emailVerifiedAt?: Date;

    @Column({ nullable: true })
    lastLoginAt?: Date;

    @Column({ default: true })
    isActive: boolean;

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;

    // Relations
    @ManyToMany(() => Organization)
    @JoinTable({
        name: 'user_organizations',
        joinColumn: { name: 'userId', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'organizationId', referencedColumnName: 'id' },
    })
    organizations: Organization[];

    @ManyToMany(() => Workspace)
    @JoinTable({
        name: 'user_workspaces',
        joinColumn: { name: 'userId', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'workspaceId', referencedColumnName: 'id' },
    })
    workspaces: Workspace[];

    @OneToMany(() => Project, (project) => project.owner)
    projects: Project[];

    // Computed properties
    get fullName(): string {
        return `${this.firstName} ${this.lastName}`;
    }
}
