import { Locator, Page } from "@playwright/test";

export { chooseFrench } from "../task/solve-load-helpers";
export {
  expectKnownDefect,
  countRequests,
} from "../task/task-form-fields-helpers";
export {
  openCreateForm as openUserForm,
  uniqueEmail,
  uniqueName as uniqueUserName,
  emailOfLength,
} from "../users/user-create-helpers";
export {
  openCreateForm as openClassForm,
  uniqueName as uniqueClassName,
} from "../classes/class-create-helpers";
export {
  openCreateForm as openLessonForm,
  createStoredClass,
  unique,
} from "../sessions/session-form-fields-helpers";

// English
export const nameRequired = "Name is a required field";
export const emailRequired = "Email address is a required field";
export const emailInvalid = "Email address must be a valid email";
export const nameTooLong = "Name must be at most 100 characters";
export const emailTooLong = "Email address must be at most 255 characters";
export const classNameTooLong = "Name must be at most 60 characters";
export const teacherRequired = "teacherId is a required field";
export const titleRequired = "Title is a required field";
export const sharingTypeRequired = "Sharing Type is a required field";
export const descriptionRequired = "Description is a required field";
export const titleTooLong = "Title must be at most 60 characters";
export const descriptionTooLong = "Description must be at most 2000 characters";

// French
export const nameRequiredFr = "Nom est un champ requis";
export const emailRequiredFr = "Adresse e-mail est un champ requis";
export const emailInvalidFr = "Adresse e-mail doit être un e-mail valide";
export const nameTooLongFr = "Nom doit comporter au maximum 100 caractères";
export const classNameTooLongFr = "Nom doit comporter au maximum 60 caractères";
export const teacherRequiredFr = "teacherId est un champ requis";

/** Every error text drawn inside a form. */
export const errorsIn = (form: Locator): Locator =>
  form.locator('[data-part="error-text"]');

/** The field group (label, input and error text) of a field by its test id. */
export const groupOf = (page: Page, form: Locator, testId: string): Locator =>
  form
    .locator('[data-scope="field"][data-part="root"]')
    .filter({ has: page.locator(`[data-testid="${testId}"]`) });
