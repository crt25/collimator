import { expect, test } from "../../helpers";
import { analysesPathOf } from "../sessions/starred-solutions-helpers";
import { expectKnownDefect } from "./task-form-fields-helpers";
import { refocus } from "./task-view-helpers";
import {
  AnalysesBody,
  createPresentLesson,
  openPresent,
  PresentPageModel,
  reshapeAnalyses,
  routeShowApp,
} from "./showcase-present-helpers";
import {
  submitNewStudent,
  waitForAnalyses,
} from "./showcase-selection-helpers";

const numbered = PresentPageModel.numbered;

test.describe("/class/{id}/session/{id}/task/{id}/showcase/present: new data while presenting", () => {
  test("keeps the slides and the slide shown when the analyses come again in another order with another solution among them", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    await routeShowApp(page);
    const state = await reshapeAnalyses(page, lesson);
    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );
    await present.next.click();
    await present.expectCurrent(`2.${students[1].nickname}`);
    const other = await submitNewStudent(request, apiURL, lesson);
    await waitForAnalyses(request, apiURL, lesson, [other]);
    state.change = (body): AnalysesBody => ({
      ...body,
      studentAnalyses: [...body.studentAnalyses].reverse(),
    });

    await refocus(page, analysesPathOf(lesson));

    await expect(present.slides).toHaveCount(2);
    await expect
      .poll(() => present.slideTexts())
      .toEqual(numbered(students.map((student) => student.nickname)));
    await present.expectCurrent(`2.${students[1].nickname}`);
  });

  test("takes the page down when new data no longer holds the solution of the slide shown (known defect)", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    await routeShowApp(page);
    const state = await reshapeAnalyses(page, lesson);
    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );
    await present.next.click();
    await present.expectCurrent(`2.${students[1].nickname}`);
    // the control: the same data again changes nothing
    await refocus(page, analysesPathOf(lesson));
    await expect(present.slides).toHaveCount(2);
    await present.expectCurrent(`2.${students[1].nickname}`);
    state.change = (body): AnalysesBody => ({
      ...body,
      studentAnalyses: body.studentAnalyses.filter(
        (analysis) => analysis.studentId !== students[1].studentId,
      ),
    });

    await refocus(page, analysesPathOf(lesson));

    await expectKnownDefect(
      expect(present.heading).toBeVisible({ timeout: 1000 }),
    );
    await expect(
      page.getByText("Application error: a client-side exception has occurred"),
    ).toBeVisible();
  });
});
