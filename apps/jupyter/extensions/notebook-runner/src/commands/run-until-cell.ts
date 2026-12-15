import { JupyterFrontEnd } from "@jupyterlab/application";
import {
  INotebookTracker,
  NotebookActions,
  NotebookPanel,
} from "@jupyterlab/notebook";
import { runUntilCellCommand } from "../command";
import { messages } from "../i18n/messages";
import { formatMessage } from "../i18n/intl";
import { AppCrtIframeApi, ToastType } from "../iframe-rpc/src";
import { sendMessage } from "../send-message";
import { waitForPackagesOrNotify } from "./wait-for-packages";

const logModule = "[Jupyter][commands/run-until-cell]";

/**
 * Runs all cells from the top up to and including the selected one,
 * and with them the Otter checks in between.
 */
export const registerRunUntilCellCommand = (
  app: JupyterFrontEnd,
  notebookTracker: INotebookTracker,
  sendRequest: AppCrtIframeApi["sendRequest"],
): void => {
  // further clicks during the wait would each queue another run
  const waitingNotebooks = new WeakSet<NotebookPanel>();

  app.commands.addCommand(runUntilCellCommand, {
    iconClass: "fa fa-step-forward",
    caption: formatMessage(messages.runUntilCell),
    execute: async () => {
      const currentNotebook = notebookTracker.currentWidget;
      // the selection can change while we wait for the packages
      const lastCellId = currentNotebook?.content.activeCell?.model.id;

      if (!currentNotebook || !lastCellId) {
        console.warn(`${logModule} No selected cell to run until.`);
        return;
      }

      if (waitingNotebooks.has(currentNotebook)) {
        return;
      }

      waitingNotebooks.add(currentNotebook);
      const isReady = await waitForPackagesOrNotify(
        currentNotebook,
        sendRequest,
      ).finally(() => {
        waitingNotebooks.delete(currentNotebook);
      });

      if (!isReady) {
        return;
      }

      const { content: notebook, context } = currentNotebook;
      // moving a cell replaces its widget with a copy, which keeps the id
      const lastIndex = notebook.widgets.findIndex(
        (cell) => cell.model.id === lastCellId,
      );

      if (lastIndex === -1) {
        await sendMessage(
          formatMessage(messages.runUntilCellGoneTitle),
          formatMessage(messages.runUntilCellGoneBody),
          ToastType.Error,
          sendRequest,
        ).catch((error) => {
          console.error(
            `${logModule} Failed to show error notification:`,
            error,
          );
        });
        return;
      }

      const cells = notebook.widgets.slice(0, lastIndex + 1);

      await NotebookActions.runCells(notebook, cells, context.sessionContext);
      console.debug(`${logModule} finished running cells`);
    },
  });
};
