import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { FileFieldsInterceptor } from "@nestjs/platform-express";
import "multer";
import { Student, User, UserType } from "@prisma/client";
import { JsonToObjectsInterceptor } from "src/utilities/json-to-object-interceptor";
import { AuthenticatedUser } from "../authentication/authenticated-user.decorator";
import { AuthenticatedStudent } from "../authentication/authenticated-student.decorator";
import { NonUserRoles, Roles } from "../authentication/role.decorator";
import { AuthorizationService } from "../authorization/authorization.service";
import { ErrorCode, ErrorCodeDto } from "../exceptions/error-codes";
import {
  CreateTaskDto,
  ExistingTaskDto,
  UpdateTaskDto,
  DeletedTaskDto,
  CopyTaskDto,
  TaskId,
} from "./dto";
import {
  TaskInUseByClassOrLessonWithStudentsError,
  TasksService,
  TaskInOtherUsersLessonError,
  DuplicateReferenceSolutionError,
} from "./tasks.service";
import { ExistingTaskWithReferenceSolutionsDto } from "./dto/existing-task-with-reference-solutions.dto";

@Controller("tasks")
@ApiTags("tasks")
@ApiExtraModels(ErrorCodeDto)
export class TasksController {
  constructor(
    private readonly tasksService: TasksService,
    private readonly authorizationService: AuthorizationService,
  ) {}

  @Post()
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    type: CreateTaskDto,
    description: "The task to create",
  })
  @ApiCreatedResponse({ type: ExistingTaskDto })
  @ApiForbiddenResponse()
  @ApiBadRequestResponse()
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: "taskFile", maxCount: 1 },
      { name: "referenceSolutionsFiles" },
    ]),
    JsonToObjectsInterceptor(["referenceSolutions"]),
  )
  async create(
    @AuthenticatedUser() user: User,
    @Body() createTaskDto: CreateTaskDto,
    @UploadedFiles()
    files: {
      taskFile?: Express.Multer.File[];
      referenceSolutionsFiles?: Express.Multer.File[];
    },
  ): Promise<ExistingTaskDto> {
    const { referenceSolutions, ...rest } = createTaskDto;

    const referenceSolutionsFiles = files.referenceSolutionsFiles || [];
    const taskFile = files.taskFile?.[0];

    if (!taskFile) {
      throw new BadRequestException("Task file is required");
    }

    if (referenceSolutions.filter((s) => s.isInitial).length !== 1) {
      throw new BadRequestException(
        "There must be exactly one initial solution",
      );
    }

    if (referenceSolutions.length !== referenceSolutionsFiles.length) {
      throw new BadRequestException(
        "The number of reference solutions must match the number of files",
      );
    }

    // Only admins can create public tasks
    if (rest.isPublic && user.type !== UserType.ADMIN) {
      throw new ForbiddenException("Only admins can create public tasks");
    }

    const task = await this.tasksService.create(
      {
        ...rest,
        creatorId: user.id,
      },
      taskFile.mimetype,
      taskFile.buffer,
      referenceSolutions,
      referenceSolutionsFiles,
    );

    // Newly created task cannot be in use
    return ExistingTaskDto.fromQueryResult({ ...task, isInUse: false });
  }

  @Get()
  @Roles([UserType.ADMIN, UserType.TEACHER])
  @ApiQuery({
    name: "includeSoftDelete",
    required: false,
    type: Boolean,
  })
  @ApiOkResponse({ type: ExistingTaskDto, isArray: true })
  async findAll(
    @AuthenticatedUser() user: User,
    @Query("includeSoftDelete", new ParseBoolPipe({ optional: true }))
    includeSoftDelete?: boolean,
  ): Promise<ExistingTaskDto[]> {
    // TODO: add pagination support
    const publicTasks = await this.tasksService.findManyWithInUseStatus(
      true,
      undefined,
      includeSoftDelete,
    );

    const teacherId = user.type === UserType.TEACHER ? user.id : undefined;

    const privateTasks = await this.tasksService.findManyWithInUseStatus(
      false,
      teacherId || undefined,
      includeSoftDelete,
    );

    return privateTasks
      .concat(publicTasks)
      .map((task) => ExistingTaskDto.fromQueryResult(task));
  }

  @Get(":id")
  @Roles([UserType.ADMIN, UserType.TEACHER, NonUserRoles.STUDENT])
  @ApiQuery({
    name: "includeSoftDelete",
    required: false,
    type: Boolean,
  })
  @ApiOkResponse({ type: ExistingTaskDto })
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  async findOne(
    @AuthenticatedUser() user: User | null,
    @AuthenticatedStudent() student: Student | null,
    @Param("id", ParseIntPipe) id: TaskId,
    @Query("includeSoftDelete", new ParseBoolPipe({ optional: true }))
    includeSoftDelete?: boolean,
  ): Promise<ExistingTaskDto> {
    const isAuthorized = await this.authorizationService.canViewTask(
      user,
      student,
      id,
    );

    if (!isAuthorized) {
      throw new ForbiddenException();
    }

    const [task, isInUse] = await Promise.all([
      this.tasksService.findByIdOrThrow(id, includeSoftDelete),
      // todo: probably needs to include soft delete too
      this.tasksService.isTaskInUse(id),
    ]);

    return ExistingTaskDto.fromQueryResult({ ...task, isInUse });
  }

  @Get(":id/with-reference-solutions")
  // Students must never read reference solutions: the response embeds each
  // reference solution's file (base64) and its tests, i.e. the task's answers.
  // Only the teacher-facing task detail and reference solution pages use this
  // endpoint; the student flow reads the task through `:id` and `:id/download`.
  @Roles([UserType.ADMIN, UserType.TEACHER])
  @ApiOkResponse({ type: ExistingTaskWithReferenceSolutionsDto })
  @ApiQuery({
    name: "includeSoftDelete",
    required: false,
    type: Boolean,
  })
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  async findOneWithReferenceSolutions(
    @AuthenticatedUser() user: User | null,
    @Param("id", ParseIntPipe) id: TaskId,
    @Query("includeSoftDelete", new ParseBoolPipe({ optional: true }))
    includeSoftDelete?: boolean,
  ): Promise<ExistingTaskWithReferenceSolutionsDto> {
    // students are already excluded by the role guard above
    const isAuthorized = await this.authorizationService.canViewTask(
      user,
      null,
      id,
    );

    if (!isAuthorized) {
      throw new ForbiddenException();
    }

    const [task, isInUse] = await Promise.all([
      this.tasksService.findByIdOrThrowWithReferenceSolutions(
        id,
        includeSoftDelete,
      ),
      this.tasksService.isTaskInUse(id),
    ]);

    // workaround for bug where class-transformer loses the Uint8Array type
    // see https://github.com/typestack/class-transformer/issues/1815
    // Buffers do not seem to be affected by this bug
    task.referenceSolutions.forEach(
      (solution) =>
        (solution.solution.data = Buffer.from(solution.solution.data)),
    );

    return ExistingTaskWithReferenceSolutionsDto.fromQueryResult({
      ...task,
      isInUse,
    });
  }

  @Get(":id/download")
  @Roles([UserType.ADMIN, UserType.TEACHER, NonUserRoles.STUDENT])
  @ApiOkResponse(/*??*/)
  @ApiQuery({
    name: "includeSoftDelete",
    required: false,
    type: Boolean,
  })
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  async downloadOne(
    @AuthenticatedUser() user: User | null,
    @AuthenticatedStudent() student: Student | null,
    @Param("id", ParseIntPipe) id: TaskId,
    @Query("includeSoftDelete", new ParseBoolPipe({ optional: true }))
    includeSoftDelete?: boolean,
  ): Promise<StreamableFile> {
    const isAuthorized = await this.authorizationService.canViewTask(
      user,
      student,
      id,
    );

    if (!isAuthorized) {
      throw new ForbiddenException();
    }

    const task = await this.tasksService.downloadByIdOrThrow(
      id,
      includeSoftDelete,
    );
    return new StreamableFile(task.data, {
      type: task.mimeType,
    });
  }

  @Patch(":id")
  @ApiConsumes("multipart/form-data")
  @ApiCreatedResponse({ type: ExistingTaskDto })
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({
    description: "Task is in use by one or more classes and cannot be modified",
  })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: "taskFile", maxCount: 1 },
      { name: "referenceSolutionsFiles" },
    ]),
    JsonToObjectsInterceptor(["referenceSolutions"]),
  )
  @ApiQuery({
    name: "includeSoftDelete",
    required: false,
    type: Boolean,
  })
  @ApiBadRequestResponse({
    description: "Duplicate reference solution file content",
  })
  async update(
    @AuthenticatedUser() user: User,
    @Param("id", ParseIntPipe) id: TaskId,
    @Body() updateTaskDto: UpdateTaskDto,
    @UploadedFiles()
    files: {
      taskFile?: Express.Multer.File[];
      referenceSolutionsFiles?: Express.Multer.File[];
    },
    @Query("includeSoftDelete", new ParseBoolPipe({ optional: true }))
    includeSoftDelete?: boolean,
  ): Promise<ExistingTaskDto> {
    const isAuthorized = await this.authorizationService.canUpdateTask(
      user,
      id,
    );

    if (!isAuthorized) {
      throw new ForbiddenException();
    }

    const referenceSolutionsFiles = files.referenceSolutionsFiles || [];
    const taskFile = files.taskFile?.[0];

    if (taskFile === undefined) {
      throw new BadRequestException("Task file is required");
    }

    const { referenceSolutions, ...rest } = updateTaskDto;

    if (referenceSolutions.length !== referenceSolutionsFiles.length) {
      throw new BadRequestException(
        "The number of reference solutions must match the number of files",
      );
    }

    // Only admins can make tasks public
    if (rest.isPublic && user.type !== UserType.ADMIN) {
      throw new ForbiddenException("Only admins can make tasks public");
    }

    try {
      const task = await this.tasksService.update(
        id,
        rest,
        taskFile.mimetype,
        taskFile.buffer,
        referenceSolutions,
        referenceSolutionsFiles,
        includeSoftDelete,
      );

      // If update succeeded, task was not in use (service throws if in use)
      return ExistingTaskDto.fromQueryResult({ ...task, isInUse: false });
    } catch (error) {
      if (error instanceof TaskInUseByClassOrLessonWithStudentsError) {
        throw new ConflictException({
          errorCode: ErrorCode.TASK_IN_USE_BY_LESSON_OR_CLASS_WITH_STUDENTS,
        });
      }
      if (error instanceof TaskInOtherUsersLessonError) {
        throw new ConflictException({
          errorCode: ErrorCode.TASK_IN_OTHER_USERS_LESSON,
        });
      }
      if (error instanceof DuplicateReferenceSolutionError) {
        throw new BadRequestException({
          errorCode: ErrorCode.DUPLICATE_REFERENCE_SOLUTION,
        });
      }
      throw error;
    }
  }

  @Post(":id/copy")
  @ApiCreatedResponse({ type: ExistingTaskDto })
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiBadRequestResponse()
  async copy(
    @AuthenticatedUser() user: User,
    @Param("id", ParseIntPipe) id: TaskId,
    @Body() copyTaskDto: CopyTaskDto,
  ): Promise<ExistingTaskDto> {
    const isAuthorized = await this.authorizationService.canCopyTask(user, id);

    if (!isAuthorized) {
      throw new ForbiddenException();
    }

    const task = await this.tasksService.copy(id, copyTaskDto.title, user.id);
    return ExistingTaskDto.fromQueryResult({ ...task, isInUse: false });
  }

  @Delete(":id")
  @ApiQuery({
    name: "includeSoftDelete",
    required: false,
    type: Boolean,
  })
  @ApiOkResponse({ type: DeletedTaskDto })
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({
    description: "Task is in use by one or more classes and cannot be deleted",
  })
  async remove(
    @AuthenticatedUser() user: User,
    @Param("id", ParseIntPipe) id: TaskId,
  ): Promise<DeletedTaskDto> {
    const isAuthorized = await this.authorizationService.canDeleteTask(
      user,
      id,
    );

    if (!isAuthorized) {
      throw new ForbiddenException();
    }

    try {
      const deletedTask = await this.tasksService.deleteById(id);
      return DeletedTaskDto.fromQueryResult({ ...deletedTask, isInUse: false });
    } catch (error) {
      if (error instanceof TaskInUseByClassOrLessonWithStudentsError) {
        throw new ConflictException({
          errorCode: ErrorCode.TASK_IN_USE_BY_LESSON_OR_CLASS_WITH_STUDENTS,
        });
      }
      if (error instanceof TaskInOtherUsersLessonError) {
        throw new ConflictException({
          errorCode: ErrorCode.TASK_IN_OTHER_USERS_LESSON,
        });
      }
      throw error;
    }
  }
}
