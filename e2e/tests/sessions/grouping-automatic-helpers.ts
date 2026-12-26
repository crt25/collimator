/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  analysesBody,
  analysisLesson,
  analysisPageOf,
  answerAnalyses,
  chooseOption,
  computingNote,
  groupHeadings,
  groupSection,
  groupingCheckbox,
  nicknameFor,
  subtaskSelect,
  toggleGrouping,
  watchText,
} from "./analysis-page-helpers";
import {
  recordPicture,
  readPicture,
  type Picture,
} from "./chart-points-helpers";
import { hover, placesAfter, readBox } from "./chart-tooltip-helpers";
import { testDto } from "./progress-overview-helpers";
import { studentOf, referenceOf } from "./analysis-ast-mapping-helpers";
import { actor, call, lit, listener, flag, seq } from "./code-distance-ast";
import type { Node } from "./code-distance-ast";
import type { Lesson } from "../task/solve-submit-helpers";
import type {
  CurrentStudentAnalysisDto,
  ReferenceAnalysisDto,
} from "@/api/collimator/generated/models";

export { expect };
export {
  analysesBody,
  chooseOption,
  computingNote,
  groupHeadings,
  groupSection,
  groupingCheckbox,
  nicknameFor,
  toggleGrouping,
  watchText,
  hover,
  placesAfter,
  readBox,
  readPicture,
};
export { chooseSubtask } from "./analysis-page-helpers";
export {
  addFilter,
  criteria,
  press,
  readOut,
  thumbs,
} from "../form/form-checkbox-and-ranges-helpers";
export type { Node };

/**
 * A program of `count` statements which all call the function `family`:
 * programs of one family differ little from each other (by their size only),
 * programs of different families have no label in common.
 */
export const family = (name: string, count: number): Node[] => [
  actor([listener(flag, seq(...callsOf(name, count)))]),
];

const callsOf = (name: string, count: number): Node[] =>
  Array.from({ length: count }, () => call(name, lit("1")));

/**
 * A program of two parts, one for each component (the id of the sub-task):
 * `first` calls of the first family in component "one" and `second` calls of
 * the second family in component "two".
 */
export const twoParts = (
  one: [string, number],
  two: [string, number],
): Node[] => [
  actor([listener(flag, seq(...callsOf(...one)))], [], "one"),
  actor([listener(flag, seq(...callsOf(...two)))], [], "two"),
];

/** One analysis of the answer: its program, tests and whether it is starred. */
export type Member = {
  program: Node[] | string;
  tests?: boolean[];
  starred?: boolean;
  /** Only for references: the title the tag shows. */
  title?: string;
  /** Only for references: the initial task solution. */
  initial?: boolean;
};

export const passed = (count: number, failed = 0): boolean[] => [
  ...Array.from({ length: count }, () => true),
  ...Array.from({ length: failed }, () => false),
];

const testsOf = (tests: boolean[]) => tests.map(testDto);

/** The title of the reference solution with the number (0 for the first). */
export const titleOf = (index: number): string => `model answer ${index + 1}`;

/** The nickname of the student with the number (0 for the first). */
export const nameOf = (index: number): string => nicknameFor(1001 + index);

export const studentDtos = (
  lesson: Lesson,
  students: Member[],
): CurrentStudentAnalysisDto[] =>
  students.map((member, index) => {
    const dto = studentOf(lesson, 1001 + index, member.program);

    return {
      ...dto,
      tests: member.tests ? testsOf(member.tests) : dto.tests,
      isReferenceSolution: member.starred ?? false,
    };
  });

export const referenceDtos = (
  lesson: Lesson,
  references: Member[],
): ReferenceAnalysisDto[] =>
  references.map((member, index) => {
    const dto = referenceOf(
      lesson,
      member.program,
      member.title ?? titleOf(index),
    );

    return {
      ...dto,
      isInitialTaskSolution: member.initial ?? false,
      tests: member.tests ? testsOf(member.tests) : dto.tests,
    };
  });

export type Opened = {
  lesson: Lesson;
  answered: Awaited<ReturnType<typeof answerAnalyses>>;
  /** The nicknames of the students, in the order of the answer. */
  names: string[];
  /** The titles of the references, in the order of the answer. */
  titles: string[];
};

/**
 * Opens the analysis page of a new lesson in which the students (1001, 1002,
 * ...) and the reference solutions have been analysed. The chart is recorded
 * so that the places of its points can be hovered.
 */
export const openGroups = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof analysisLesson>[0],
  apiURL: string,
  students: Member[],
  references: Member[] = [],
): Promise<Opened> => {
  const lesson = await analysisLesson(request, apiURL);
  await recordPicture(page);
  const answered = await answerAnalyses(
    page,
    lesson,
    analysesBody(
      studentDtos(lesson, students),
      referenceDtos(lesson, references),
    ),
  );
  await page.goto(`${baseURL}${analysisPageOf(lesson)}`);
  await subtaskSelect(page).waitFor();

  return {
    lesson,
    answered,
    names: students.map((_, index) => nameOf(index)),
    titles: references.map((member, index) => member.title ?? titleOf(index)),
  };
};

export type Contents = { students: string[]; references: string[] };

/** The tags of every group under "Comparison": label -> students and references. */
export const contentsOf = (page: Page): Promise<Record<string, Contents>> =>
  page.evaluate(() => {
    const result: Record<string, Contents> = {};
    const sections = document.querySelectorAll(
      "[data-scope='collapsible'][data-part='root']",
    );
    for (const section of sections) {
      const heading = [...section.querySelectorAll("h2, h3, h4")].find(
        (element) => /^Group: /.test(element.textContent ?? ""),
      );
      if (!heading) {
        continue;
      }
      const label = (heading.textContent ?? "").replace("Group: ", "").trim();
      const read = (title: string): string[] => {
        const head = [...section.querySelectorAll("h2, h3, h4")].find(
          (element) => element.textContent?.trim() === title,
        );

        return [...(head?.parentElement?.querySelectorAll("button") ?? [])].map(
          (button) => button.textContent?.trim() ?? "",
        );
      };
      result[label] = {
        students: read("Student solutions"),
        references: read("Reference solutions"),
      };
    }

    return result;
  });

/** The labels of the group headings in the order of the page. */
export const labelsOf = async (page: Page): Promise<string[]> =>
  (await groupHeadings(page).allInnerTexts()).map((text) =>
    text.replace("Group: ", "").trim(),
  );

/** Waits until the page shows exactly these groups (names sorted per list). */
export const expectContents = async (
  page: Page,
  want: Record<string, { students?: string[]; references?: string[] }>,
): Promise<void> => {
  const sorted = (list: string[] | undefined): string[] =>
    [...(list ?? [])].sort();
  const wanted = Object.fromEntries(
    Object.entries(want).map(([label, contents]) => [
      label,
      {
        students: sorted(contents.students),
        references: sorted(contents.references),
      },
    ]),
  );
  await expect
    .poll(async () => {
      const found = await contentsOf(page);

      return Object.fromEntries(
        Object.entries(found).map(([label, contents]) => [
          label,
          {
            students: sorted(contents.students),
            references: sorted(contents.references),
          },
        ]),
      );
    })
    .toEqual(wanted);
};

/** Switches the automatic grouping on and waits until the groups are shown. */
export const switchOn = async (page: Page): Promise<void> => {
  await toggleGrouping(page);
  await expect(computingNote(page)).toHaveCount(0);
};

/** What the box shows for the point at the place with the index. */
export const pointAt = async (page: Page, count: number, index: number) => {
  const places = await placesAfter(page, count);
  await hover(page, places[index]);

  return (await readBox(page)).points;
};

export type { Picture };
