import type { Page } from "playwright/test";

export type SubmissionResult = {
  passedTests: { name: string; contextName: string; identifier: string }[];
  failedTests: { name: string; contextName: string; identifier: string }[];
};

type SubmissionMessage = {
  id: number;
  method: string;
  result?: SubmissionResult;
  error?: string;
};

/**
 * Asks the app for the submission with `getSubmission` and returns the whole response, which has
 * either a result or an error. The id tells apart several requests in one test.
 */
export const requestSubmissionMessage = async (
  pwPage: Page,
  id: number,
): Promise<SubmissionMessage> => {
  await pwPage.evaluate((id) => {
    const event = new window.MockMessageEvent(window.parent, {
      id,
      method: "getSubmission",
    });

    window.dispatchEvent(event);
  }, id);

  await pwPage.waitForFunction(
    (id) =>
      window.postedMessages.some((m) => {
        const message = m.message as { id?: number; method?: string };

        return message.method === "getSubmission" && message.id === id;
      }),
    id,
  );

  return pwPage.evaluate((id) => {
    const posted = window.postedMessages.find((m) => {
      const message = m.message as { id?: number; method?: string };

      return message.method === "getSubmission" && message.id === id;
    });

    return posted!.message as SubmissionMessage;
  }, id);
};

/** Like requestSubmissionMessage, for requests that are expected to succeed. */
export const requestSubmission = async (
  pwPage: Page,
  id: number,
): Promise<SubmissionResult> => {
  const message = await requestSubmissionMessage(pwPage, id);

  if (message.result === undefined) {
    throw new Error(`getSubmission failed: ${message.error}`);
  }

  return message.result;
};
