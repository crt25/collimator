import { Test, TestingModule } from "@nestjs/testing";
import { CoreModule } from "src/core/core.module";
import { mockConfigModule } from "src/utilities/test/mock-config.service";
import { PrismaService } from "src/prisma/prisma.service";
import { ErrorCode } from "../exceptions/error-codes";
import {
  TasksService,
  DuplicateReferenceSolutionError,
  ReferenceSolutionInput,
} from "./tasks.service";

describe("TasksService", () => {
  let service: TasksService;
  let taskId: number;
  let module: TestingModule;

  beforeEach(async () => {
    module = await Test.createTestingModule({
      imports: [CoreModule, mockConfigModule],
      providers: [TasksService],
    }).compile();

    service = module.get<TasksService>(TasksService);
    const prisma = module.get<PrismaService>(PrismaService);

    const task = await prisma.task.create({
      data: {
        title: "Test Task",
        description: "A task for testing",
        type: "SCRATCH",
        mimeType: "application/pdf",
        data: Buffer.from("test-data"),
      },
    });
    taskId = task.id;
  });

  afterEach(() => {
    module.close();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("copy", () => {
    let prisma: PrismaService;
    let userId: number;

    const createReferenceSolution = (
      title: string,
      content: string,
      isInitial: boolean,
      deletedAt: Date | null = null,
    ): Promise<unknown> =>
      prisma.referenceSolution.create({
        data: {
          title,
          description: `${title} description`,
          isInitial,
          deletedAt,
          task: { connect: { id: taskId } },
          solution: {
            create: {
              taskId,
              data: Buffer.from(content),
              mimeType: "application/json",
              hash: service.computeSolutionHash(Buffer.from(content)),
              // a removed reference solution has its solution removed too
              deletedAt,
            },
          },
          tests: {
            create: [
              {
                identifier: `${title}-id`,
                name: `${title} test`,
                contextName: "ctx",
                passed: true,
              },
              {
                name: `${title} deleted test`,
                passed: false,
                deletedAt: new Date(),
              },
            ],
          },
        },
      });

    beforeEach(async () => {
      prisma = module.get<PrismaService>(PrismaService);

      const user = await prisma.user.create({
        data: {
          email: `copier-${Date.now()}-${Math.random()}@example.com`,
          authenticationProvider: "MICROSOFT",
          type: "TEACHER",
        },
      });
      userId = user.id;

      await prisma.task.update({
        where: { id: taskId },
        data: { isPublic: true },
      });

      await createReferenceSolution("Initial", "initial-content", true);
      await createReferenceSolution("Full", "full-content", false);
      await createReferenceSolution(
        "Removed",
        "removed-content",
        false,
        new Date(),
      );
    });

    it("copies the task as a private task owned by the copier with the given title", async () => {
      const copy = await service.copy(taskId, "My copy", userId);

      expect(copy.id).not.toBe(taskId);
      expect(copy.title).toBe("My copy");
      expect(copy.isPublic).toBe(false);
      expect(copy.creatorId).toBe(userId);
      expect(copy.description).toBe("A task for testing");
      expect(copy.type).toBe("SCRATCH");

      const file = await service.downloadByIdOrThrow(copy.id);
      expect(Buffer.from(file.data).toString()).toBe("test-data");
      expect(file.mimeType).toBe("application/pdf");
    });

    it("copies only non-deleted reference solutions with their solution files and tests", async () => {
      const copy = await service.copy(taskId, "My copy", userId);

      const copied = await service.findByIdOrThrowWithReferenceSolutions(
        copy.id,
      );
      const solutions = [...copied.referenceSolutions].sort((a, b) =>
        a.title.localeCompare(b.title),
      );

      expect(
        solutions.map((s) => ({
          title: s.title,
          description: s.description,
          isInitial: s.isInitial,
          data: Buffer.from(s.solution.data).toString(),
          mimeType: s.solution.mimeType,
          tests: s.tests.map((t) => ({
            identifier: t.identifier,
            name: t.name,
            contextName: t.contextName,
            passed: t.passed,
          })),
        })),
      ).toEqual(
        [
          ["Full", "full-content", false],
          ["Initial", "initial-content", true],
        ].map(([title, data, isInitial]) => ({
          title,
          description: `${title} description`,
          isInitial,
          data,
          mimeType: "application/json",
          tests: [
            {
              identifier: `${title}-id`,
              name: `${title} test`,
              contextName: "ctx",
              passed: true,
            },
          ],
        })),
      );

      const source =
        await service.findByIdOrThrowWithReferenceSolutions(taskId);
      expect(source.referenceSolutions).toHaveLength(2);
    });

    it("rejects copying a soft-deleted task", async () => {
      // delete the way the app does, so its solutions are deleted too and the
      // analysis cron does not keep retrying them in the shared dev database
      await service.deleteById(taskId);

      await expect(service.copy(taskId, "My copy", userId)).rejects.toThrow();
    });
  });

  describe("update", () => {
    const duplicateBuffer = Buffer.from("same-content");

    const makeMulterFile = (content: Buffer): Express.Multer.File => ({
      buffer: content,
      mimetype: "application/octet-stream",
      fieldname: "file",
      originalname: "solution.txt",
      encoding: "utf-8",
      size: content.length,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      stream: null as any,
      destination: "",
      filename: "",
      path: "",
    });

    const makeReferenceSolution = (
      overrides: Partial<ReferenceSolutionInput> = {},
    ): ReferenceSolutionInput => ({
      title: "Solution",
      description: "A solution",
      isInitial: false,
      tests: [],
      ...overrides,
    });

    const duplicateReferenceSolutions = [
      makeReferenceSolution({ title: "Solution A" }),
      makeReferenceSolution({ title: "Solution B" }),
    ];

    const duplicateFiles = [
      makeMulterFile(duplicateBuffer),
      makeMulterFile(duplicateBuffer),
    ];

    it("should throw DuplicateReferenceSolutionError with correct error code when two reference solutions have the same file content", async () => {
      const promise = service.update(
        taskId,
        { title: "Updated Task" },
        "application/pdf",
        new Uint8Array(duplicateBuffer),
        duplicateReferenceSolutions,
        duplicateFiles,
      );

      await expect(promise).rejects.toThrow(DuplicateReferenceSolutionError);
      await expect(promise).rejects.toMatchObject({
        errorCode: ErrorCode.DUPLICATE_REFERENCE_SOLUTION,
      });
    });

    it("should not throw DuplicateReferenceSolutionError when reference solutions have different file content", async () => {
      const files = [
        makeMulterFile(Buffer.from("content-a")),
        makeMulterFile(Buffer.from("content-b")),
      ];

      await service.update(
        taskId,
        { title: "Updated Task" },
        "application/pdf",
        new Uint8Array(Buffer.from("task-data")),
        duplicateReferenceSolutions,
        files,
      );

      const updatedTask = await service.findByIdOrThrow(taskId);
      expect(updatedTask.title).toBe("Updated Task");
    });
  });
});
