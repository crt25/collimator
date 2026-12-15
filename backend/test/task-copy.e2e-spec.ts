import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { User, UserType } from "@prisma/client";
import * as request from "supertest";
import { ApiModule } from "src/api/api.module";
import { CoreModule } from "src/core/core.module";
import { PrismaService } from "src/prisma/prisma.service";
import { mockConfigModule } from "src/utilities/test/mock-config.service";
import { defaultAdmin, defaultTeacher } from "test/seed";
import { createClassWithId } from "./helpers/class";
import { createSessionWithId } from "./helpers/session";
import { createStudent } from "./helpers/student";
import {
  createSolution,
  createStudentSolution,
  createTask,
} from "./helpers/task";
import { adminUserToken, createUser, ensureUserExists } from "./helpers/user";

let mockToken = "";

jest.mock("src/api/authentication/helpers.ts", () => ({
  ...jest.requireActual("src/api/authentication/helpers.ts"),
  getTokenFromExecutionContext: jest.fn(() => mockToken),
}));

const teacherToken = "teacherUserToken";
const otherTeacherToken = "otherTeacherToken";

describe("POST /tasks/:id/copy (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const taskId = 2301;

  beforeEach(async () => {
    // as test/helpers getApp, plus the validation pipe that main.ts installs
    const moduleFixture = await Test.createTestingModule({
      imports: [mockConfigModule, CoreModule, ApiModule],
    })
      .overrideProvider(PrismaService)
      .useFactory({ factory: () => jestPrisma.client })
      .compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);

    await ensureUserExists(app, defaultAdmin, adminUserToken);
    await ensureUserExists(app, defaultTeacher, teacherToken);
    const other: User = await createUser(app, {
      id: 2103,
      type: UserType.TEACHER,
    });
    await ensureUserExists(app, other, otherTeacherToken);

    await createTask(app, {
      id: taskId,
      creatorId: defaultTeacher.id,
      title: "source",
      description: "source description",
    });
    mockToken = teacherToken;
  });

  afterEach(() => app.close());

  const copy = (id: number, body: object): request.Test =>
    request(app.getHttpServer()).post(`/tasks/${id}/copy`).send(body);

  it("returns a private copy that keeps description, type and data", async () => {
    await prisma.task.update({
      where: { id: taskId },
      data: { isPublic: true },
    });

    const response = await copy(taskId, { title: "the copy" }).expect(201);

    expect(response.body).toMatchObject({
      title: "the copy",
      description: "source description",
      type: "SCRATCH",
      creatorId: defaultTeacher.id,
      isPublic: false,
      isInUse: false,
    });
    const stored = await prisma.task.findUniqueOrThrow({
      where: { id: response.body.id },
    });
    expect(Buffer.from(stored.data).toString()).toBe("test data");
    expect(stored.mimeType).toBe("application/json");
  });

  it("refuses another teacher", async () => {
    mockToken = otherTeacherToken;

    await copy(taskId, { title: "taken" }).expect(403);
  });

  // Fails on purpose, decision open: the pull request says authors and admins
  // can copy "any task they can access", which includes public tasks of others.
  // Today only the creator and admins may copy (403).
  it("lets another teacher copy a public task", async () => {
    await prisma.task.update({
      where: { id: taskId },
      data: { isPublic: true },
    });
    mockToken = otherTeacherToken;

    await copy(taskId, { title: "taken" }).expect(201);
  });

  it("makes an admin the owner of their copy of someone else's task", async () => {
    mockToken = adminUserToken;

    const response = await copy(taskId, { title: "admin copy" }).expect(201);

    expect(response.body.creatorId).toBe(defaultAdmin.id);
  });

  it("answers 404 to an admin for an unknown task", async () => {
    mockToken = adminUserToken;

    await copy(999999, { title: "nothing" }).expect(404);
  });

  it("answers 404 to an admin for a soft-deleted task", async () => {
    await prisma.task.update({
      where: { id: taskId },
      data: { deletedAt: new Date() },
    });
    mockToken = adminUserToken;

    await copy(taskId, { title: "gone" }).expect(404);
  });

  it("answers 403 to a teacher for an unknown task", async () => {
    await copy(999999, { title: "nothing" }).expect(403);
  });

  it.each([
    ["a missing title", {}],
    ["an empty title", { title: "" }],
    ["a title of 61 characters", { title: "a".repeat(61) }],
  ])("rejects %s", async (_name, body) => {
    await copy(taskId, body).expect(400);
  });

  // Fails on purpose, decision open: the UI refuses a blank title, the API
  // accepts it (201). Assumes the API should refuse it too.
  it("rejects a title of spaces only", async () => {
    await copy(taskId, { title: "   " }).expect(400);
  });

  it("accepts a title of 60 characters", async () => {
    await copy(taskId, { title: "a".repeat(60) }).expect(201);
  });

  it("does not take over the lessons and student work of the source", async () => {
    await createClassWithId(app, { id: 2201, teacherId: defaultTeacher.id });
    await createSessionWithId(app, { id: 2401, classId: 2201 });
    const student = await createStudent(app, { id: 2501 });
    const hash = Buffer.from("student-work");
    await createSolution(app, { taskId, hash });
    await createStudentSolution(app, {
      id: 2601,
      taskId,
      solutionHash: hash,
      studentId: student.id,
      sessionId: 2401,
    });

    const response = await copy(taskId, { title: "unused" }).expect(201);

    const where = { taskId: response.body.id };
    await expect(prisma.sessionTask.count({ where })).resolves.toBe(0);
    await expect(prisma.studentSolution.count({ where })).resolves.toBe(0);
    await expect(prisma.solution.count({ where })).resolves.toBe(0);
  });
});
