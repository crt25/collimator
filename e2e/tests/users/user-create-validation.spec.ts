import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { UserFormPageModel } from "./user-form-page-model";
import {
  countRequests,
  emailInvalid,
  emailOfLength,
  emailRequired,
  emailTooLong,
  errorTexts,
  nameRequired,
  failureText,
  nameTooLong,
  openCreateForm,
  openCreateFormFromList,
  uniqueEmail,
  uniqueName,
  usersPath,
  waitForCreate,
} from "./user-create-helpers";

test.describe("/user/create validation", () => {
  let form: UserFormPageModel;
  let posts: { count: number };

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    posts = countRequests(page, "POST", usersPath);
    form = await openCreateForm(page, baseURL!);
  });

  test("asks for a name and an email when the form is empty and sends nothing", async ({
    page,
    baseURL,
  }) => {
    await form.submitButton.click();

    await expect(form.form.getByText(nameRequired)).toBeVisible();
    await expect(form.form.getByText(emailRequired)).toBeVisible();
    await expect(errorTexts(page)).toHaveCount(2);
    expect(posts.count).toBe(0);
    await expect(page).toHaveURL(`${baseURL}/user/create`);
  });

  test("shows the required message under the field it belongs to", async ({
    page,
  }) => {
    await form.submitButton.click();

    const nameGroup = form.form.getByRole("group").filter({
      has: page.getByTestId("name"),
    });
    const emailGroup = form.form.getByRole("group").filter({
      has: page.getByTestId("email"),
    });
    await expect(nameGroup.getByText(nameRequired)).toBeVisible();
    await expect(nameGroup.getByText(emailRequired)).toHaveCount(0);
    await expect(emailGroup.getByText(emailRequired)).toBeVisible();
    await expect(emailGroup.getByText(nameRequired)).toHaveCount(0);
    expect(posts.count).toBe(0);
    await expect(errorTexts(page)).toHaveCount(2);
  });

  for (const email of ["not-an-email", "a@", "a b@example.com"]) {
    test(`rejects the address "${email}" and sends nothing`, async ({
      page,
    }) => {
      await form.inputs.name.fill(uniqueName());
      await form.inputs.email.fill(email);

      await form.submitButton.click();

      await expect(form.form.getByText(emailInvalid)).toBeVisible();
      await expect(errorTexts(page)).toHaveCount(1);
      expect(posts.count).toBe(0);
    });
  }

  test("accepts a name of 100 characters", async ({ page, baseURL }) => {
    form = await openCreateFormFromList(page, baseURL!);
    const name = "a".repeat(100);
    await form.inputs.name.fill(name);
    await form.inputs.email.fill(uniqueEmail());

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON().name).toBe(name);
    await expect(form.form.getByText(nameTooLong)).toHaveCount(0);
  });

  test("rejects a name of 101 characters and sends nothing", async ({
    page,
  }) => {
    await form.inputs.name.fill("a".repeat(101));
    await form.inputs.email.fill(uniqueEmail());

    await form.submitButton.click();

    await expect(form.form.getByText(nameTooLong)).toBeVisible();
    await expect(errorTexts(page)).toHaveCount(1);
    expect(posts.count).toBe(0);
  });

  test("accepts an address of 254 characters", async ({ page, baseURL }) => {
    form = await openCreateFormFromList(page, baseURL!);
    const email = emailOfLength(254);
    expect(email).toHaveLength(254);
    await form.inputs.name.fill(uniqueName());
    await form.inputs.email.fill(email);

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON().email).toBe(email);
    await expect(form.form.getByText(emailTooLong)).toHaveCount(0);
  });

  // the form and the API both allow 255 characters, the API's address check
  // does not (known quirk?)
  test("sends an address of 255 characters which the server then refuses (known quirk?)", async ({
    page,
  }) => {
    const email = emailOfLength(255);
    expect(email).toHaveLength(255);
    await form.inputs.name.fill(uniqueName());
    await form.inputs.email.fill(email);

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.request().postDataJSON().email).toBe(email);
    expect(response.status()).toBe(400);
    await expect(page.getByText(failureText)).toBeVisible();
    await expect(form.form.getByText(emailTooLong)).toHaveCount(0);
    await expect(form.form.getByText(emailInvalid)).toHaveCount(0);
  });

  test("rejects an address of 256 characters and sends nothing", async ({
    page,
  }) => {
    const email = emailOfLength(256);
    expect(email).toHaveLength(256);
    await form.inputs.name.fill(uniqueName());
    await form.inputs.email.fill(email);

    await form.submitButton.click();

    await expect(form.form.getByText(emailTooLong)).toBeVisible();
    await expect(form.form.getByText(emailInvalid)).toHaveCount(0);
    await expect(errorTexts(page)).toHaveCount(1);
    expect(posts.count).toBe(0);
  });

  test("shows errors only after the first submit and follows the typing afterwards", async ({
    page,
  }) => {
    await form.inputs.name.fill(uniqueName());
    await form.inputs.email.fill("x");

    await expect(errorTexts(page)).toHaveCount(0);

    await form.submitButton.click();

    await expect(form.form.getByText(emailInvalid)).toBeVisible();

    await form.inputs.email.fill(uniqueEmail());

    await expect(errorTexts(page)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });

  test("brings an error back when the typing makes the value invalid again", async ({
    page,
  }) => {
    await form.submitButton.click();
    await expect(form.form.getByText(nameRequired)).toBeVisible();

    await form.inputs.name.fill("a");

    await expect(form.form.getByText(nameRequired)).toHaveCount(0);

    await form.inputs.name.fill("");

    await expect(form.form.getByText(nameRequired)).toBeVisible();
    expect(posts.count).toBe(0);
    await expect(errorTexts(page)).toHaveCount(2);
  });

  test("accepts a name of only spaces and stores it (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    form = await openCreateFormFromList(page, baseURL!);
    await form.inputs.name.fill("   ");
    await form.inputs.email.fill(uniqueEmail());

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON().name).toBe("   ");
    await expect(form.form.getByText(nameRequired)).toHaveCount(0);
  });

  test("rejects an address of only spaces and sends nothing", async ({
    page,
  }) => {
    await form.inputs.name.fill(uniqueName());
    await form.inputs.email.fill("   ");

    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveCount(1);
    await expect(form.form.getByText(emailInvalid)).toBeVisible();
    expect(posts.count).toBe(0);
  });

  test("submits with Enter in a field like the button", async ({
    page,
    baseURL,
  }) => {
    form = await openCreateFormFromList(page, baseURL!);
    const name = uniqueName();
    const email = uniqueEmail();
    await form.inputs.name.fill(name);
    await form.inputs.email.fill(email);

    const created = waitForCreate(page);
    await form.inputs.email.press("Enter");

    const response = await created;
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON()).toEqual({
      name,
      email,
      authenticationProvider: "MICROSOFT",
      type: "TEACHER",
    });
    expect(posts.count).toBe(1);
  });
});
