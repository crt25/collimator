import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import { focusUntil } from "../robustness/data-loading-helpers";
import {
  analysesBody,
  at,
  cutX,
  expectGroups,
  openGrid,
  studentsOf,
} from "./grouping-manual-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: manual groups when the data change", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("moves a student into the other group when a new answer puts it on the other side of a split line", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(1, 1), at(2, 2), at(5, 1)];
    const { scale, names, lesson, answered } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );
    await cutX(page, scale, 3.5);
    await expectGroups(page, names, {
      A: [names[0], names[1]],
      B: [names[2]],
    });

    answered.use(
      analysesBody(studentsOf(lesson, [at(1, 1), at(4, 2), at(5, 1)])),
    );
    const asked = answered.urls.length;
    await focusUntil(page, () => answered.urls.length > asked);

    await expectGroups(page, names, {
      A: [names[0]],
      B: [names[1], names[2]],
    });
  });
});
