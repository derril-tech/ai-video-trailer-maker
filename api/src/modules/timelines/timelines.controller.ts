import {
    Controller,
    Get,
    Post,
    Put,
    Delete,
    Body,
    Param,
    Query,
    UseGuards,
    Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TimelinesService } from './timelines.service';
import { CreateTimelineDto } from './dto/create-timeline.dto';
import { UpdateTimelineDto } from './dto/update-timeline.dto';
import { GenerateEditPlanDto } from './dto/generate-edit-plan.dto';
import { Timeline } from './entities/timeline.entity';

@ApiTags('timelines')
@Controller('timelines')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class TimelinesController {
    constructor(private readonly timelinesService: TimelinesService) { }

    @Post()
    @ApiOperation({ summary: 'Create a new timeline' })
    @ApiResponse({ status: 201, description: 'Timeline created successfully' })
    async create(
        @Body() createTimelineDto: CreateTimelineDto,
        @Request() req: any,
    ): Promise<Timeline> {
        return this.timelinesService.create(createTimelineDto, req.user.id);
    }

    @Get()
    @ApiOperation({ summary: 'Get all timelines for user' })
    @ApiResponse({ status: 200, description: 'Timelines retrieved successfully' })
    async findAll(@Request() req: any): Promise<Timeline[]> {
        return this.timelinesService.findAllByUser(req.user.id);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get timeline by ID' })
    @ApiResponse({ status: 200, description: 'Timeline retrieved successfully' })
    async findOne(@Param('id') id: string, @Request() req: any): Promise<Timeline> {
        return this.timelinesService.findOne(id, req.user.id);
    }

    @Put(':id')
    @ApiOperation({ summary: 'Update timeline' })
    @ApiResponse({ status: 200, description: 'Timeline updated successfully' })
    async update(
        @Param('id') id: string,
        @Body() updateTimelineDto: UpdateTimelineDto,
        @Request() req: any,
    ): Promise<Timeline> {
        return this.timelinesService.update(id, updateTimelineDto, req.user.id);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete timeline' })
    @ApiResponse({ status: 200, description: 'Timeline deleted successfully' })
    async remove(@Param('id') id: string, @Request() req: any): Promise<void> {
        return this.timelinesService.remove(id, req.user.id);
    }

    @Post('generate-edit-plan')
    @ApiOperation({ summary: 'Generate edit plan for video' })
    @ApiResponse({ status: 201, description: 'Edit plan generated successfully' })
    async generateEditPlan(
        @Body() generateEditPlanDto: GenerateEditPlanDto,
        @Request() req: any,
    ): Promise<any> {
        return this.timelinesService.generateEditPlan(generateEditPlanDto, req.user.id);
    }

    @Get(':id/segments')
    @ApiOperation({ summary: 'Get timeline segments' })
    @ApiResponse({ status: 200, description: 'Segments retrieved successfully' })
    async getSegments(@Param('id') id: string, @Request() req: any): Promise<any[]> {
        return this.timelinesService.getSegments(id, req.user.id);
    }

    @Put(':id/segments')
    @ApiOperation({ summary: 'Update timeline segments' })
    @ApiResponse({ status: 200, description: 'Segments updated successfully' })
    async updateSegments(
        @Param('id') id: string,
        @Body() segments: any[],
        @Request() req: any,
    ): Promise<any[]> {
        return this.timelinesService.updateSegments(id, segments, req.user.id);
    }

    @Post(':id/duplicate')
    @ApiOperation({ summary: 'Duplicate timeline' })
    @ApiResponse({ status: 201, description: 'Timeline duplicated successfully' })
    async duplicate(@Param('id') id: string, @Request() req: any): Promise<Timeline> {
        return this.timelinesService.duplicate(id, req.user.id);
    }

    @Post(':id/export')
    @ApiOperation({ summary: 'Export timeline' })
    @ApiResponse({ status: 200, description: 'Timeline exported successfully' })
    async export(
        @Param('id') id: string,
        @Body() exportOptions: any,
        @Request() req: any,
    ): Promise<any> {
        return this.timelinesService.export(id, exportOptions, req.user.id);
    }
}
