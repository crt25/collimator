import { JupyterFrontEnd } from "@jupyterlab/application";
import { INotebookTracker, NotebookActions } from "@jupyterlab/notebook";
import { NotebookRunnerState } from "../notebook-runner-state";
import { runAllCellsCommand } from "../command";
import { AppCrtIframeApi } from "../iframe-rpc/src";
import { waitForPackagesOrNotify } from "./wait-for-packages";

const logModule = "[Jupyter][commands/run-all-cells]";

export const registerRunAllCellsCommand = (
  state: NotebookRunnerState,
  app: JupyterFrontEnd,
  notebookTracker: INotebookTracker,
  sendRequest: AppCrtIframeApi["sendRequest"],
): void => {
  app.commands.addCommand(runAllCellsCommand, {
    iconClass: "fa fa-play-circle",
    execute: async () => {
      const currentNotebook = notebookTracker.currentWidget;

      if (currentNotebook === null) {
        console.warn(`${logModule} No active notebook to run cells in.`);
        return;
      }

      if (!(await waitForPackagesOrNotify(currentNotebook, sendRequest))) {
        return;
      }

      await NotebookActions.runAll(
        currentNotebook.content,
        currentNotebook.context.sessionContext,
      );
      console.debug(`${logModule} finished running cells`);
    },
  });
};
