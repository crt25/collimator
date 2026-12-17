import { Injectable, Logger } from "@nestjs/common";
import { Prisma, Student, User, UserType } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";

@Injectable()
export class AuthorizationService {
  private readonly logger = new Logger(AuthorizationService.name);

  constructor(private readonly prisma: PrismaService) {}

  protected async isUserTeacherOfClass(
    userId: number,
    classId: number,
  ): Promise<boolean> {
    const klass = await this.prisma.class.findUnique({
      where: { id: classId, teacherId: userId, deletedAt: null },
      select: { id: true },
    });

    return klass !== null;
  }

  async canSignInStudent(teacher: User, classId: number): Promise<boolean> {
    if (teacher.type !== UserType.ADMIN && teacher.type !== UserType.TEACHER) {
      this.logger.warn(
        `Authorization denied: user (id: ${teacher.id}) cannot sign in students - not admin or teacher`,
      );
      return false;
    }

    const canSignIn = await this.isUserTeacherOfClass(teacher.id, classId);
    if (!canSignIn) {
      this.logger.warn(
        `Authorization denied: user (id: ${teacher.id}) cannot sign in students for class (id: ${classId})`,
      );
    }
    return canSignIn;
  }

  async canUpdateUser(
    authenticatedUser: User,
    userId: number,
    newUserType: UserType,
  ): Promise<boolean> {
    if (authenticatedUser.type === UserType.ADMIN) {
      return true;
    }

    // if the user is not an admin, they can only update their own user type
    // but not change their own user type
    const canUpdate =
      authenticatedUser.id === userId && authenticatedUser.type === newUserType;

    if (!canUpdate) {
      this.logger.warn(
        `Authorization denied: user (id: ${authenticatedUser.id}) cannot update user (id: ${userId})`,
      );
    }
    return canUpdate;
  }

  async canViewUser(authenticatedUser: User, userId: number): Promise<boolean> {
    return (
      // everybody can view themselves
      authenticatedUser.id === userId ||
      // admins can view all users
      authenticatedUser.type === UserType.ADMIN
    );
  }

  protected async isAdminOrCreatorOfTask(
    authenticatedUser: User,
    taskId: number,
  ): Promise<boolean> {
    if (authenticatedUser.type === UserType.ADMIN) {
      return true;
    }

    const task = await this.prisma.task.findUnique({
      where: { id: taskId, creatorId: authenticatedUser.id, deletedAt: null },
      select: { id: true },
    });

    return task !== null;
  }

  /**
   * A task may be read by an admin, by its creator, by any user while it is
   * public, and by a student taking part in a session that uses it. This
   * mirrors what the task list already returns, so nothing a user cannot
   * discover through the list becomes reachable by guessing an id.
   */
  async canViewTask(
    authenticatedUser: User | null,
    authenticatedStudent: Student | null,
    taskId: number,
  ): Promise<boolean> {
    if (authenticatedUser !== null) {
      if (authenticatedUser.type === UserType.ADMIN) {
        return true;
      }

      const task = await this.prisma.task.findFirst({
        where: {
          id: taskId,
          deletedAt: null,
          OR: [{ isPublic: true }, { creatorId: authenticatedUser.id }],
        },
        select: { id: true },
      });

      return task !== null;
    }

    if (authenticatedStudent !== null) {
      // the student flow reads a task by id alone, without naming a session,
      // so any session they take part in that uses the task authorizes it
      const sessionTask = await this.prisma.sessionTask.findFirst({
        where: {
          taskId,
          deletedAt: null,
          task: { deletedAt: null },
          session: {
            deletedAt: null,
            class: { deletedAt: null },
            ...this.participatesInSession(authenticatedStudent.id),
          },
        },
        select: { taskId: true },
      });

      return sessionTask !== null;
    }

    return false;
  }

  async canUpdateTask(
    authenticatedUser: User,
    taskId: number,
  ): Promise<boolean> {
    return this.isAdminOrCreatorOfTask(authenticatedUser, taskId);
  }

  async canDeleteTask(
    authenticatedUser: User,
    taskId: number,
  ): Promise<boolean> {
    return this.isAdminOrCreatorOfTask(authenticatedUser, taskId);
  }

  async canCopyTask(authenticatedUser: User, taskId: number): Promise<boolean> {
    // whoever can see a task can copy it
    return this.canViewTask(authenticatedUser, null, taskId);
  }

  protected async isAdminOrTeacherOfClass(
    authenticatedUser: User,
    classId: number,
  ): Promise<boolean> {
    if (authenticatedUser.type === UserType.ADMIN) {
      return true;
    }

    return this.isUserTeacherOfClass(authenticatedUser.id, classId);
  }

  async canListClassesOfTeacher(
    authenticatedUser: User,
    teacherId?: number,
  ): Promise<boolean> {
    if (authenticatedUser.type === UserType.ADMIN) {
      return true;
    }

    // teachers can only list their own classes
    return (
      authenticatedUser.type === UserType.TEACHER &&
      teacherId !== undefined &&
      authenticatedUser.id === teacherId
    );
  }

  async canViewClass(
    authenticatedUser: User,
    classId: number,
  ): Promise<boolean> {
    return this.isAdminOrTeacherOfClass(authenticatedUser, classId);
  }

  async canUpdateClass(
    authenticatedUser: User,
    classId: number,
  ): Promise<boolean> {
    return this.isAdminOrTeacherOfClass(authenticatedUser, classId);
  }

  async canDeleteClass(
    authenticatedUser: User,
    classId: number,
  ): Promise<boolean> {
    const canDelete = await this.isAdminOrTeacherOfClass(
      authenticatedUser,
      classId,
    );
    if (!canDelete) {
      this.logger.warn(
        `Authorization denied: user (id: ${authenticatedUser.id}) cannot delete class (id: ${classId})`,
      );
    }
    return canDelete;
  }

  async canCreateSession(
    authenticatedUser: User,
    classId: number,
  ): Promise<boolean> {
    return this.isAdminOrTeacherOfClass(authenticatedUser, classId);
  }

  async canListSessions(
    authenticatedUser: User,
    classId: number,
  ): Promise<boolean> {
    return this.isAdminOrTeacherOfClass(authenticatedUser, classId);
  }

  protected async isAdminOrTeacherOfSession(
    authenticatedUser: User,
    sessionId: number,
  ): Promise<boolean> {
    if (authenticatedUser.type === UserType.ADMIN) {
      return true;
    }

    const session = await this.prisma.session.findUnique({
      where: {
        id: sessionId,
        class: {
          teacherId: authenticatedUser.id,
          deletedAt: null,
          teacher: { deletedAt: null },
        },
        deletedAt: null,
      },
      select: { id: true },
    });

    return authenticatedUser.type === UserType.TEACHER && session !== null;
  }

  async canViewSession(
    authenticatedUser: User | null,
    authenticatedStudent: Student | null,
    sessionId: number,
  ): Promise<boolean> {
    if (authenticatedUser) {
      return this.isAdminOrTeacherOfSession(authenticatedUser, sessionId);
    }

    if (authenticatedStudent) {
      const session = await this.prisma.session.findUnique({
        where: {
          id: sessionId,
          deletedAt: null,
          OR: [
            {
              class: {
                deletedAt: null,
                students: {
                  some: {
                    studentId: authenticatedStudent.id,
                    deletedAt: null,
                  },
                },
              },
            },
            { isAnonymous: true },
          ],
        },
        select: { id: true },
      });

      return session !== null;
    }

    return false;
  }

  async canUpdateSession(
    authenticatedUser: User,
    sessionId: number,
  ): Promise<boolean> {
    return this.isAdminOrTeacherOfSession(authenticatedUser, sessionId);
  }

  async canDeleteSession(
    authenticatedUser: User,
    sessionId: number,
  ): Promise<boolean> {
    const canDelete = await this.isAdminOrTeacherOfSession(
      authenticatedUser,
      sessionId,
    );
    if (!canDelete) {
      this.logger.warn(
        `Authorization denied: user (id: ${authenticatedUser.id}) cannot delete session (id: ${sessionId})`,
      );
    }
    return canDelete;
  }

  /**
   * A student takes part in a session if they either joined it anonymously or
   * if they are an authenticated student of the class the session belongs to.
   */
  private participatesInSession(studentId: number): Prisma.SessionWhereInput {
    return {
      OR: [
        {
          anonymousStudents: {
            some: { studentId, deletedAt: null },
          },
        },
        {
          class: {
            deletedAt: null,
            students: {
              some: { studentId, deletedAt: null },
            },
          },
        },
      ],
    };
  }

  /**
   * Checks that every given task is part of its given session and that the
   * student takes part in each session. When a classId is given, every session
   * must also belong to that class.
   */
  protected async isStudentOfSessionTasks(
    authenticatedStudent: Student,
    sessionTasks: Array<{ sessionId: number; taskId: number }>,
    classId?: number,
  ): Promise<boolean> {
    if (sessionTasks.length === 0) {
      return true;
    }

    const uniquePairs = [
      ...new Map(
        sessionTasks.map((pair) => [`${pair.sessionId}/${pair.taskId}`, pair]),
      ).values(),
    ];

    const authorizedPairs = await this.prisma.sessionTask.findMany({
      select: { sessionId: true, taskId: true },
      where: {
        // the (non soft-deleted) SessionTask row is what makes a task part of a
        // lesson - a soft-deleted *task* is deliberately not checked here, since
        // students may legitimately still be working on it
        OR: uniquePairs,
        deletedAt: null,
        session: {
          ...(classId === undefined ? {} : { classId }),
          deletedAt: null,
          class: { deletedAt: null },
          ...this.participatesInSession(authenticatedStudent.id),
        },
      },
    });

    return authorizedPairs.length === uniquePairs.length;
  }

  async canCreateStudentSolution(
    authenticatedStudent: Student | null,
    classId: number,
    sessionId: number,
    taskId: number,
  ): Promise<boolean> {
    if (authenticatedStudent === null) {
      return false;
    }

    const canCreate = await this.isStudentOfSessionTasks(
      authenticatedStudent,
      [{ sessionId, taskId }],
      classId,
    );

    if (!canCreate) {
      this.logger.warn(
        `Authorization denied: student (id: ${authenticatedStudent.id}) cannot submit a solution for class (id: ${classId}), session (id: ${sessionId}), task (id: ${taskId})`,
      );
    }

    return canCreate;
  }

  async canTrackStudentActivities(
    authenticatedStudent: Student | null,
    activities: { sessionId: number; taskId: number }[],
  ): Promise<boolean> {
    if (authenticatedStudent === null) {
      return false;
    }

    // the same session/task pair is commonly tracked repeatedly - only check it once
    const distinctSessionTasks = new Map(
      activities.map(({ sessionId, taskId }) => [
        `${sessionId}/${taskId}`,
        { sessionId, taskId },
      ]),
    );

    const sessionTasks = [...distinctSessionTasks.values()];

    const canTrack = await this.isStudentOfSessionTasks(
      authenticatedStudent,
      sessionTasks,
    );

    if (!canTrack) {
      this.logger.warn(
        `Authorization denied: student (id: ${authenticatedStudent.id}) cannot track activities for the requested sessions/tasks`,
      );
    }

    return canTrack;
  }

  async canListSolutions(
    authenticatedUser: User,
    sessionId: number,
  ): Promise<boolean> {
    if (authenticatedUser.type === UserType.ADMIN) {
      return true;
    }

    const session = await this.prisma.session.findUnique({
      where: {
        id: sessionId,
        class: { teacherId: authenticatedUser.id, deletedAt: null },
        deletedAt: null,
      },
      select: { id: true },
    });

    return authenticatedUser.type === UserType.TEACHER && session !== null;
  }

  async canListCurrentAnalyses(
    authenticatedUser: User,
    sessionId: number,
  ): Promise<boolean> {
    if (authenticatedUser.type === UserType.ADMIN) {
      return true;
    }

    const session = await this.prisma.session.findUnique({
      where: {
        id: sessionId,
        class: { teacherId: authenticatedUser.id, deletedAt: null },
        deletedAt: null,
      },
      select: { id: true },
    });

    return authenticatedUser.type === UserType.TEACHER && session !== null;
  }

  async canViewStudentSolution(
    authenticatedUser: User | null,
    authenticatedStudent: Student | null,
    studentSolutionId: number,
  ): Promise<boolean> {
    if (authenticatedUser === null && authenticatedStudent === null) {
      return false;
    }

    if (authenticatedUser && authenticatedUser.type === UserType.ADMIN) {
      return true;
    }

    const solution = await this.prisma.studentSolution.findUniqueOrThrow({
      where: {
        id: studentSolutionId,
        deletedAt: null,
        session: {
          deletedAt: null,
          class: {
            deletedAt: null,
          },
        },
      },
      include: {
        student: { select: { id: true } },
        session: { select: { class: { select: { teacherId: true } } } },
      },
    });

    if (authenticatedStudent) {
      // if we submitted the solution, we can view it
      return solution.student.id === authenticatedStudent.id;
    }

    if (authenticatedUser && authenticatedUser.type === UserType.TEACHER) {
      // if we are the teacher of the class, we can view the solution
      return solution.session.class.teacherId === authenticatedUser.id;
    }

    // this line is not reachable but typescript doesn't know that
    // the first guard ensures that either authenticatedUser or authenticatedStudent is not null
    return false;
  }

  async canViewSolution(
    authenticatedUser: User | null,
    authenticatedStudent: Student | null,
    taskId: number,
    solutionHash: Uint8Array,
  ): Promise<boolean> {
    if (authenticatedUser === null && authenticatedStudent === null) {
      return false;
    }

    if (authenticatedUser && authenticatedUser.type === UserType.ADMIN) {
      return true;
    }

    const baseWhere = {
      taskId_hash: { taskId, hash: solutionHash },
    };

    if (authenticatedStudent) {
      // students may only view solutions they submitted
      const solution = await this.prisma.solution.findUnique({
        select: { taskId: true },
        where: {
          ...baseWhere,
          deletedAt: null,
          studentSolutions: {
            some: {
              student: { id: authenticatedStudent.id, deletedAt: null },
              deletedAt: null,
            },
          },
        },
      });

      return solution !== null;
    }

    if (authenticatedUser && authenticatedUser.type === UserType.TEACHER) {
      // users may view solutions submitted by students in their class
      // and reference solutions.
      const solution = await this.prisma.solution.findUnique({
        select: { taskId: true },
        where: {
          ...baseWhere,
          deletedAt: null,
          OR: [
            {
              studentSolutions: {
                some: {
                  deletedAt: null,
                  session: {
                    deletedAt: null,
                    class: {
                      teacherId: authenticatedUser.id,
                      deletedAt: null,
                      teacher: { deletedAt: null },
                    },
                  },
                },
              },
            },
            {
              referenceSolutions: {
                some: {
                  deletedAt: null,
                  task: { deletedAt: null },
                },
              },
            },
          ],
        },
      });

      return solution !== null;
    }

    // this line is not reachable but typescript doesn't know that
    // the first guard ensures that either authenticatedUser or authenticatedStudent is not null
    return false;
  }

  async canUpdateStudentReferenceSolution(
    authenticatedUser: User | null,
    classId: number,
    sessionId: number,
    includeSoftDelete = false,
  ): Promise<boolean> {
    if (authenticatedUser === null) {
      return false;
    }

    if (authenticatedUser && authenticatedUser.type === UserType.ADMIN) {
      return true;
    }

    const softDeleteFilter = includeSoftDelete ? {} : { deletedAt: null };

    const session = await this.prisma.session.findUnique({
      select: { id: true },
      where: {
        id: sessionId,
        classId,
        ...softDeleteFilter,
        class: {
          teacherId: authenticatedUser.id,
          ...softDeleteFilter,
        },
      },
    });

    return authenticatedUser.type === UserType.TEACHER && session !== null;
  }
}
