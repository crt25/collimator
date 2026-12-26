import { expect, test } from "../../helpers";
import { returningTeacher } from "./oidc-redirect-helpers";
import { openCard, passwords } from "./teacher-key-setup-helpers";

test.describe("the card in a browser in French", () => {
  test.use({ locale: "fr-FR" });

  test("shows the texts of a first sign-in in French", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL);

    await expect(
      page.getByText("Compléter la connexion", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Configurer le chiffrement pour les identités des élèves",
        {
          exact: true,
        },
      ),
    ).toBeVisible();
    await expect(
      page.getByText("Mot de passe de secours", { exact: true }),
    ).toBeVisible();
    await expect(model.submit).toHaveValue("Se connecter");
    await expect(page.getByText("Complete Sign In")).toHaveCount(0);
  });

  test("shows the texts of a returning sign-in in French", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: await returningTeacher(passwords.first),
    });

    await expect(
      page.getByText(
        "Entrez votre mot de passe pour accéder aux identités cryptées des élèves",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(model.backupPassword).toHaveCount(0);
  });

  test("shows the error of a wrong password in French", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: await returningTeacher(passwords.first),
    });

    await model.signIn("not-the-password");

    await expect(model.field("password")).toContainText(
      "Échec de la décryption, essayez un autre mot de passe.",
    );
  });
});
