import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  actor,
  callStatement,
  chooseSubtask,
  declaration,
  expect,
  expectRanges,
  listener,
  openCounts,
  subtaskValue,
} from "./criteria-declarations-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the declarations and calls of a chosen sub-task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("counts no call of a function which is declared in a component that is cut away (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      [
        actor([listener([callStatement("f")])], [], "Sprite1"),
        actor([listener([])], [declaration("f")], "Stage"),
      ],
    ]);
    await expectRanges(page, {
      functionDeclaration: "1 - 1",
      customFunctionCall: "1 - 1",
    });

    await chooseSubtask(page, "Sprite1");

    await expect(subtaskValue(page)).toHaveText("Sprite1");
    await expectRanges(page, {
      functionDeclaration: "0 - 0",
      customFunctionCall: "0 - 0",
    });
  });
});
