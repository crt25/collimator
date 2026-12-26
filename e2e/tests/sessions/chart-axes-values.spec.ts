import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  aside,
  axes,
  expectSeen,
  nicknameFor,
  openShapes,
  put,
  type AxisValue,
} from "./chart-axes-helpers";

const students = [1001, 1002, 1003].map((id) => nicknameFor(id));

/** The criterion put on the other axis while `value` is tested. */
const lonely = (value: AxisValue): AxisValue => aside(value);

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the number of each axis", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const { value, name } of axes) {
    test(`puts every solution at its number of ${name} on the x axis`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      await openShapes(page, baseURL!, request, apiURL);
      const other = lonely(value);
      await put(page, "y", other);

      await put(page, "x", value);

      await expectSeen(page, value, other, students);
    });

    test(`puts every solution at its number of ${name} on the y axis`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      await openShapes(page, baseURL!, request, apiURL);
      const other = lonely(value);
      await put(page, "x", other);

      await put(page, "y", value);

      await expectSeen(page, other, value, students);
    });
  }

  test("names the chosen criteria in the rows of the box", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    await put(page, "x", "condition");
    await put(page, "y", "loop");

    await expectSeen(page, "condition", "loop", students);
  });
});
