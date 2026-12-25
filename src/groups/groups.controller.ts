import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Req,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateGroupDto } from './dto/create-group.dto';
import {
  GroupMemberDto,
  UpdateGroupMemberRoleDto,
} from './dto/group-member.dto';
import { GroupsService } from './groups.service';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@Controller('user/group')
@UseGuards(JwtAuthGuard)
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Get('groups')
  listGroups(@Req() request: AuthenticatedRequest) {
    return this.groupsService.listGroups(request.user.id);
  }

  @Post()
  createGroup(
    @Req() request: AuthenticatedRequest,
    @Body() createGroupDto: CreateGroupDto,
  ) {
    return this.groupsService.createGroup(request.user.id, createGroupDto);
  }

  @Post('add')
  addMember(
    @Req() request: AuthenticatedRequest,
    @Body() groupMemberDto: GroupMemberDto,
  ) {
    return this.groupsService.addMember(request.user.id, groupMemberDto);
  }

  @Delete()
  removeMember(
    @Req() request: AuthenticatedRequest,
    @Body() groupMemberDto: GroupMemberDto,
  ) {
    return this.groupsService.removeMember(request.user.id, groupMemberDto);
  }

  @Get()
  getMembers(
    @Req() request: AuthenticatedRequest,
    @Query('groupId') groupId?: string,
  ) {
    const headerGroupId = request.headers['x-group-id'];
    const selectedGroupId =
      groupId ??
      (typeof headerGroupId === 'string' ? headerGroupId : undefined);
    return this.groupsService.getMembers(request.user.id, selectedGroupId);
  }

  @Patch('role')
  updateMemberRole(
    @Req() request: AuthenticatedRequest,
    @Body() updateGroupMemberRoleDto: UpdateGroupMemberRoleDto,
  ) {
    return this.groupsService.updateMemberRole(
      request.user.id,
      updateGroupMemberRoleDto,
    );
  }
}
