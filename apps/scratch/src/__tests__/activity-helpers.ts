import type { ConsoleMessage, Page } from "playwright/test";
import type { ScratchEditorPage } from "./page-objects/scratch-editor";

/** A block as the project json of a snapshot has it. */
export type SnapshotBlock = {
  opcode: string;
  parent: string | null;
  next: string | null;
  topLevel: boolean;
  shadow: boolean;
  fields: Record<string, [string, string | null]>;
  inputs: Record<string, unknown>;
};

/** The project json of a snapshot: what the student's project looked like when the activity was sent. */
export type Snapshot = {
  targets: {
    name: string;
    blocks: Record<string, SnapshotBlock>;
    comments: Record<string, { blockId: string | null }>;
  }[];
};

/** A student activity the app has posted to the platform. */
export type Activity = {
  jsonrpc: string;
  id: number;
  method: string;
  /** the keys of `params`, sorted */
  paramKeys: string[];
  action: string;
  data: Record<string, unknown>;
  /** the type of the `solution` blob */
  solutionType: string;
  /** the `solution` blob, parsed */
  solution: Snapshot;
};

/**
 * The student activities posted so far, in order. The solution is a blob: it does not survive the
 * trip from the page, so it is read and parsed inside the page.
 */
export const postedActivities = (pwPage: Page): Promise<Activity[]> =>
  pwPage.evaluate(() =>
    Promise.all(
      window.postedMessages
        .map(
          (m) =>
            m.message as {
              jsonrpc: string;
              id: number;
              method?: string;
              params: {
                action: string;
                data: Record<string, unknown>;
                solution: Blob;
              };
            },
        )
        .filter((message) => message.method === "postStudentAppActivity")
        .map(async (message) => ({
          jsonrpc: message.jsonrpc,
          id: message.id,
          method: message.method!,
          paramKeys: Object.keys(message.params).sort(),
          action: message.params.action,
          data: message.params.data,
          solutionType: message.params.solution.type,
          solution: JSON.parse(await message.params.solution.text()),
        })),
    ),
  );

/** The actions of the student activities posted so far, in order. */
export const postedActions = async (pwPage: Page): Promise<string[]> =>
  (await postedActivities(pwPage)).map((activity) => activity.action);

/** Waits until the app has posted at least `count` student activities with the given action. */
export const waitForActivity = async (
  pwPage: Page,
  action: string,
  count = 1,
): Promise<void> => {
  await pwPage.waitForFunction(
    ({ action, count }) =>
      window.postedMessages.filter((m) => {
        const message = m.message as {
          method?: string;
          params?: { action?: string };
        };

        return (
          message.method === "postStudentAppActivity" &&
          message.params?.action === action
        );
      }).length >= count,
    { action, count },
  );
};

/** Waits for the activities with the given action and returns all activities posted so far. */
export const activitiesAfter = async (
  pwPage: Page,
  action: string,
  count = 1,
): Promise<Activity[]> => {
  await waitForActivity(pwPage, action, count);

  return postedActivities(pwPage);
};

/**
 * Collects the errors the student activity tracking writes to the console from now on. A failed
 * request is only visible there.
 */
export const collectActivityErrors = (pwPage: Page): string[] => {
  const errors: string[] = [];

  pwPage.on("console", (message: ConsoleMessage) => {
    if (
      message.type() === "error" &&
      message.text().startsWith("[Scratch][Student Activity]")
    ) {
      errors.push(message.text());
    }
  });

  return errors;
};

/** The ids of the blocks with the given opcode in one target of a snapshot. */
export const blockIdsWithOpcode = (
  snapshot: Snapshot,
  targetIndex: number,
  opcode: string,
): string[] =>
  Object.entries(snapshot.targets[targetIndex].blocks)
    .filter(([, block]) => block.opcode === opcode)
    .map(([id]) => id);

/**
 * Presses stop, waits for its activity and returns all activities posted so far. A test that expects
 * no activity for a gesture ends with this: the stop activity is posted after anything the gesture caused.
 */
export const activitiesUntilStop = async (
  pwPage: Page,
  page: ScratchEditorPage,
): Promise<Activity[]> => {
  await page.pressStopButton();

  return activitiesAfter(pwPage, "stopAll");
};
