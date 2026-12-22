import { createHash } from "crypto";
import { Injectable, Logger } from "@nestjs/common";
import {
  Task,
  Prisma,
  Solution,
  ReferenceSolution,
  SolutionTest,
} from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { runSerializableTransaction } from "src/prisma/transactions";
import { Modify } from "src/utilities/modify";
import { PrismaTransactionClient } from "src/prisma/types";
import { ReferenceSolutionId } from "../solutions/dto";
import { ErrorCode } from "../exceptions/error-codes";
import { ApiError } from "../exceptions/exceptions";
import { TaskId } from "./dto";

export class TaskInUseByClassOrLessonWithStudentsError extends ApiError {
  constructor(
    message?: string,
    errorCode: ErrorCode = ErrorCode.TASK_IN_USE_BY_LESSON_OR_CLASS_WITH_STUDENTS,
  ) {
    super(message, errorCode);
  }
}

export class DuplicateReferenceSolutionError extends ApiError {
  constructor(
    message?: string,
    errorCode: ErrorCode = ErrorCode.DUPLICATE_REFERENCE_SOLUTION,
  ) {
    super(message, errorCode);
  }
}

export class TaskInOtherUsersLessonError extends ApiError {
  constructor(
    message?: string,
    errorCode: ErrorCode = ErrorCode.TASK_IN_OTHER_USERS_LESSON,
  ) {
    super(message, errorCode);
  }
}

export type TaskCreateInput = Omit<
  Prisma.TaskUncheckedCreateInput,
  "data" | "mimeType"
>;

export type SolutionTestInput = Prisma.SolutionTestUncheckedCreateInput;

export type ReferenceSolutionInput = Omit<
  Modify<
    Prisma.ReferenceSolutionUncheckedCreateInput,
    {
      id?: ReferenceSolutionId | null;
    }
  >,
  "taskId" | "solutionHash"
> & {
  tests: SolutionTestInput[];
};

export type TaskUpdateInput = Omit<Prisma.TaskUpdateInput, "data" | "mimeType">;
export type TaskWithoutData = Omit<Task, "data">;
export type TaskWithReferenceSolutions = Omit<Task, "data"> & {
  referenceSolutions: (Omit<ReferenceSolution, "taskId" | "solutionHash"> & {
    solution: Omit<Solution, "taskId" | "hash" | "failedAnalyses">;
    tests: SolutionTest[];
  })[];
};
export type TaskDataOnly = Pick<Task, "data" | "mimeType">;

const omitData = { data: true };

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(private readonly prisma: PrismaService) {}

  computeSolutionHash(data: Solution["data"]): Buffer {
    return createHash("sha256").update(data).digest();
  }

  findByIdOrThrow(
    id: TaskId,
    includeSoftDelete = false,
  ): Promise<TaskWithoutData> {
    return this.prisma.task.findUniqueOrThrow({
      omit: omitData,
      where: includeSoftDelete ? { id } : { id, deletedAt: null },
    });
  }

  findByIdOrThrowWithReferenceSolutions(
    id: TaskId,
    includeSoftDelete = false,
  ): Promise<TaskWithReferenceSolutions> {
    return this.prisma.task.findUniqueOrThrow({
      where: includeSoftDelete ? { id } : { id, deletedAt: null },
      include: {
        referenceSolutions: {
          where: includeSoftDelete ? undefined : { deletedAt: null },
          orderBy: { id: "asc" },
          include: {
            solution: {
              select: {
                data: true,
                mimeType: true,
                deletedAt: true,
              },
            },
            tests: {
              where: includeSoftDelete ? undefined : { deletedAt: null },
            },
          },
        },
      },
    });
  }

  downloadByIdOrThrow(
    id: TaskId,
    includeSoftDelete = false,
  ): Promise<TaskDataOnly> {
    return this.prisma.task.findUniqueOrThrow({
      select: { data: true, mimeType: true },
      where: includeSoftDelete ? { id } : { id, deletedAt: null },
    });
  }

  findMany(
    args?: Prisma.TaskFindManyArgs,
    includeSoftDelete = false,
  ): Promise<TaskWithoutData[]> {
    const where = includeSoftDelete
      ? args?.where
      : { ...args?.where, deletedAt: null };

    // construct args separately to avoid typescript deep type comparison issues
    const finalArgs: Prisma.TaskFindManyArgs = {
      ...args,
      where,
      omit: omitData,
    };

    return this.prisma.task.findMany(finalArgs);
  }

  async findManyWithInUseStatus(
    isPublic: boolean,
    creatorId: number | undefined = undefined,
    includeSoftDelete = false,
  ): Promise<(TaskWithoutData & { isInUse: boolean })[]> {
    // when enabling "strictUndefinedChecks", use Prisma.skip instead of `undefined` here
    const deletedAtCondition = includeSoftDelete ? undefined : null;

    // construct args separately to avoid typescript deep type comparison issues
    const finalArgs = {
      omit: omitData,
      where: {
        isPublic: isPublic,
        creatorId: creatorId,
        deletedAt: deletedAtCondition,
      } satisfies Prisma.TaskWhereInput,
      include: {
        sessions: {
          where: {
            deletedAt: deletedAtCondition,
            session: {
              deletedAt: deletedAtCondition,
              OR: [
                { anonymousStudents: { some: { deletedAt: null } } },
                {
                  class: {
                    deletedAt: deletedAtCondition,
                    students: {
                      some: { deletedAt: null },
                    },
                  },
                },
              ],
            },
          },
          take: 1,
          select: { taskId: true },
        },
      },
    };

    const tasks = await this.prisma.task.findMany(finalArgs);
    return tasks.map(({ sessions, ...task }) => ({
      ...task,
      isInUse: sessions.length > 0,
    }));
  }

  async create(
    task: TaskCreateInput,
    mimeType: string,
    data: Uint8Array,
    referenceSolutions: ReferenceSolutionInput[],
    referenceSolutionFiles: Express.Multer.File[],
  ): Promise<TaskWithoutData> {
    this.logger.log(`Creating task with title: ${task.title}`);

    return runSerializableTransaction(this.prisma, async (tx) => {
      const createdTask = await tx.task.create({
        data: {
          ...task,
          mimeType,
          data,
          referenceSolutions: {
            create: [],
          },
        },
        select: { id: true },
      });

      return tx.task.update({
        where: { id: createdTask.id },
        data: {
          referenceSolutions: {
            create: referenceSolutions.map((solution, index) => {
              const file = referenceSolutionFiles[index];

              const fileHash = this.computeSolutionHash(file.buffer);

              return {
                title: solution.title,
                description: solution.description,
                isInitial: solution.isInitial,
                tests: {
                  create: solution.tests,
                },
                solution: {
                  create: {
                    taskId: createdTask.id,
                    data: file.buffer,
                    mimeType: file.mimetype,
                    hash: fileHash,
                  },
                },
              };
            }),
          },
        },
        omit: omitData,
      });
    });
  }

  copy(id: TaskId, title: string, creatorId: number): Promise<TaskWithoutData> {
    return this.prisma.$transaction(async (tx) => {
      const source = await tx.task.findUniqueOrThrow({
        where: { id, deletedAt: null },
        include: {
          referenceSolutions: {
            where: { deletedAt: null },
            include: {
              solution: { select: { data: true, mimeType: true, hash: true } },
              tests: { where: { deletedAt: null } },
            },
          },
        },
      });

      const createdTask = await tx.task.create({
        data: {
          title,
          description: source.description,
          type: source.type,
          data: source.data,
          mimeType: source.mimeType,
          isPublic: false,
          creatorId,
        },
        select: { id: true },
      });

      const copied = await tx.task.update({
        where: { id: createdTask.id },
        data: {
          referenceSolutions: {
            create: source.referenceSolutions.map((referenceSolution) => ({
              title: referenceSolution.title,
              description: referenceSolution.description,
              isInitial: referenceSolution.isInitial,
              tests: {
                create: referenceSolution.tests.map((test) => ({
                  identifier: test.identifier,
                  name: test.name,
                  contextName: test.contextName,
                  passed: test.passed,
                })),
              },
              solution: {
                create: {
                  taskId: createdTask.id,
                  data: referenceSolution.solution.data,
                  mimeType: referenceSolution.solution.mimeType,
                  hash: referenceSolution.solution.hash,
                },
              },
            })),
          },
        },
        omit: omitData,
      });

      this.logger.log(`Copied task (id: ${id}) to new task (id: ${copied.id})`);
      return copied;
    });
  }

  async update(
    id: TaskId,
    task: TaskUpdateInput,
    mimeType: string,
    data: Uint8Array,
    referenceSolutions: ReferenceSolutionInput[],
    referenceSolutionFiles: Express.Multer.File[],
    includeSoftDelete = false,
  ): Promise<Task> {
    const solutionsWithFile = referenceSolutions.map(
      (referenceSolution, index) => ({
        solution: referenceSolution,
        file: referenceSolutionFiles[index],
        fileHash: this.computeSolutionHash(
          referenceSolutionFiles[index].buffer,
        ),
      }),
    );

    const newReferenceSolutions = solutionsWithFile.filter(
      (
        referenceSolution,
      ): referenceSolution is {
        solution: ReferenceSolutionInput & { id: undefined };
        file: Express.Multer.File;
        fileHash: Buffer;
      } =>
        referenceSolution.solution.id === undefined ||
        referenceSolution.solution.id === null,
    );

    const updatedReferenceSolutions = solutionsWithFile.filter(
      (
        referenceSolution,
      ): referenceSolution is {
        solution: ReferenceSolutionInput & { id: ReferenceSolutionId };
        file: Express.Multer.File;
        fileHash: Buffer;
      } =>
        referenceSolution.solution.id !== undefined &&
        referenceSolution.solution.id !== null,
    );

    const referenceSolutionWhere = includeSoftDelete
      ? {
          taskId: id,
          id: {
            notIn: referenceSolutions
              .map(({ id }) => id)
              .filter((id) => id !== undefined && id !== null),
          },
        }
      : {
          taskId: id,
          deletedAt: null,
          id: {
            notIn: referenceSolutions
              .map(({ id }) => id)
              .filter((id) => id !== undefined && id !== null),
          },
        };

    const orphanedSolutionsWhere = includeSoftDelete
      ? {
          referenceSolutions: { none: {} },
          studentSolutions: { none: {} },
        }
      : {
          deletedAt: null,
          referenceSolutions: { none: {} },
          studentSolutions: { none: {} },
        };

    const fileHashes = solutionsWithFile.map(({ fileHash }) =>
      fileHash.toString("hex"),
    );

    const uniqueFileHashes = new Set(fileHashes);
    if (uniqueFileHashes.size !== fileHashes.length) {
      throw new DuplicateReferenceSolutionError(
        ErrorCode.DUPLICATE_REFERENCE_SOLUTION,
      );
    }

    return runSerializableTransaction(this.prisma, async (tx) => {
      // named existingTask, not task, so it does not shadow the `task` update
      // input spread into tx.task.update() below - shadowing it would silently
      // drop the caller's field changes (title, description, ...).
      const existingTask = await tx.task.findUniqueOrThrow({
        where: { id, deletedAt: null },
        select: { isPublic: true, creatorId: true },
      });

      // A public task can be picked up by any teacher. Editing it changes
      // their lesson under them - and drops the reference solutions that are
      // no longer listed - which is at least as disruptive as deleting it, so
      // it is refused for the same reason deleteById refuses the deletion.
      if (existingTask.isPublic) {
        const isInUseByOthers = await this.isTaskInUseByOtherUsersTx(
          tx,
          id,
          existingTask.creatorId,
        );
        if (isInUseByOthers) {
          this.logger.warn(
            `Cannot update task (id: ${id}): public task is in use by other users`,
          );
          throw new TaskInOtherUsersLessonError();
        }
      }

      const isInUse = await this.isTaskInUseTx(tx, id);
      if (isInUse) {
        this.logger.warn(`Cannot update task (id: ${id}): task is in use`);
        throw new TaskInUseByClassOrLessonWithStudentsError();
      }

      // delete all reference solutions that are not in the new list
      await tx.referenceSolution.deleteMany({
        where: referenceSolutionWhere,
      });

      // delete all solutions without any reference
      await tx.solution.deleteMany({
        where: orphanedSolutionsWhere,
      });

      const allReferenceSolutionInputs = [
        ...newReferenceSolutions,
        ...updatedReferenceSolutions,
      ];

      if (allReferenceSolutionInputs.length > 0) {
        await tx.solution.createMany({
          data: allReferenceSolutionInputs.map(({ file, fileHash }) => ({
            taskId: id,
            hash: fileHash,
            data: file.buffer,
            mimeType: file.mimetype,
          })),
          skipDuplicates: true,
        });
      }

      // update the task
      return tx.task.update({
        data: {
          ...task,
          mimeType,
          data,
          referenceSolutions: {
            create: newReferenceSolutions.map(({ solution, fileHash }) => ({
              title: solution.title,
              description: solution.description,
              isInitial: solution.isInitial,
              tests: {
                connectOrCreate: this.getExistingTests(solution.tests).map(
                  (test) => ({
                    where: { id: test.id },
                    create: test,
                  }),
                ),
                create: this.getNewTests(solution.tests),
              },
              solution: {
                connect: {
                  taskId_hash: {
                    hash: fileHash,
                    taskId: id,
                  },
                },
              },
            })),
            update: updatedReferenceSolutions.map(({ solution, fileHash }) => ({
              where: { id: solution.id },
              data: {
                title: solution.title,
                description: solution.description,
                isInitial: solution.isInitial,
                tests: {
                  deleteMany: {
                    id: {
                      notIn: this.getExistingTests(solution.tests).map(
                        ({ id }) => id,
                      ),
                    },
                  },
                  update: this.getExistingTests(solution.tests).map((test) => ({
                    where: {
                      id: test.id,
                    },
                    data: test,
                  })),
                  create: this.getNewTests(solution.tests),
                },
                solution: {
                  connect: {
                    taskId_hash: {
                      hash: fileHash,
                      taskId: id,
                    },
                  },
                },
              },
            })),
          },
        },
        where: { id },
        omit: omitData,
      });
    });
  }

  private getNewTests(
    tests: Prisma.SolutionTestUncheckedCreateInput[],
  ): (Prisma.SolutionTestUncheckedCreateInput & { id: undefined })[] {
    return tests.filter(
      (test) => test.id === undefined || test.id === null,
    ) as (Prisma.SolutionTestUncheckedCreateInput & { id: undefined })[];
  }

  private getExistingTests(
    tests: Prisma.SolutionTestUncheckedCreateInput[],
  ): (Prisma.SolutionTestUncheckedCreateInput & { id: number })[] {
    return tests.filter(
      (test) => test.id !== undefined && test.id !== null,
    ) as (Prisma.SolutionTestUncheckedCreateInput & { id: number })[];
  }

  async isTaskInUse(id: TaskId): Promise<boolean> {
    return this.isTaskInUseTx(this.prisma, id);
  }

  private async isTaskInUseTx(
    tx: PrismaTransactionClient,
    id: TaskId,
  ): Promise<boolean> {
    const sessionWithStudents = await tx.sessionTask.findFirst({
      where: {
        taskId: id,
        // removing a task from a lesson soft-deletes the association; such a
        // lesson no longer uses the task and must not keep it locked
        deletedAt: null,
        task: {
          deletedAt: null,
        },
        session: {
          deletedAt: null,
          OR: [
            {
              anonymousStudents: {
                some: {
                  deletedAt: null,
                },
              },
            },
            {
              class: {
                deletedAt: null,
                students: {
                  some: {
                    deletedAt: null,
                  },
                },
              },
            },
          ],
        },
      },
    });

    return sessionWithStudents !== null;
  }

  private async isTaskInUseByOtherUsersTx(
    tx: PrismaTransactionClient,
    id: TaskId,
    creatorId: number | null,
  ): Promise<boolean> {
    // Check if task is used in any lesson belonging to a different user
    const teacherId = creatorId !== null ? { not: creatorId } : undefined;
    const sessionTask = await tx.sessionTask.findFirst({
      where: {
        taskId: id,
        // a task the other teacher already removed from their lesson leaves a
        // soft-deleted association behind; it must not lock the task forever
        deletedAt: null,
        session: {
          deletedAt: null,
          class: {
            teacherId,
            deletedAt: null,
          },
        },
      },
    });

    return sessionTask !== null;
  }

  async deleteById(id: TaskId): Promise<TaskWithoutData> {
    this.logger.log(`Deleting task (id: ${id})`);

    return runSerializableTransaction(this.prisma, async (tx) => {
      // Fetch task to check if it's public
      const task = await tx.task.findUniqueOrThrow({
        where: { id, deletedAt: null },
        select: { isPublic: true, creatorId: true },
      });

      // For public tasks, check if task is used in any lesson by other users
      if (task.isPublic) {
        const isInUseByOthers = await this.isTaskInUseByOtherUsersTx(
          tx,
          id,
          task.creatorId,
        );
        if (isInUseByOthers) {
          this.logger.warn(
            `Cannot delete task (id: ${id}): public task is in use by other users`,
          );
          throw new TaskInOtherUsersLessonError();
        }
      }

      // Also check if task is in use by any class with students
      const isInUse = await this.isTaskInUseTx(tx, id);
      if (isInUse) {
        throw new TaskInUseByClassOrLessonWithStudentsError();
      }

      // delete all reference solutions for this task
      await tx.solution.deleteMany({
        where: {
          taskId: id,
          referenceSolutions: {
            some: {
              taskId: id,
            },
          },
        },
      });

      await tx.referenceSolution.deleteMany({
        where: {
          taskId: id,
        },
      });

      // and the task itself
      return tx.task.delete({
        where: { id },
        omit: omitData,
      });
    });
  }
}
