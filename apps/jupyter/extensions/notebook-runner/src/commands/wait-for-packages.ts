import { NotebookPanel } from "@jupyterlab/notebook";
import { NoKernelError } from "../errors/kernel-errors";
import { waitForKernelToBePrepared } from "../kernel/kernel-preparation";
import { waitForPackagesReady } from "../packages";
import { sendMessage } from "../send-message";
import { messages } from "../i18n/messages";
import { formatMessage } from "../i18n/intl";
import { AppCrtIframeApi, ToastType } from "../iframe-rpc/src";

const logModule = "[Jupyter][commands/wait-for-packages]";

const waitingNotebooks = new WeakSet<NotebookPanel>();

/**
 * Waits until Otter is installed and the tests are available in the kernel of
 * the given notebook, which cells may depend on.
 * @returns false if no cells should be run: either the installation failed, in
 * which case the user has been notified, or another run is already waiting.
 */
export const waitForPackagesOrNotify = async (
  panel: NotebookPanel,
  sendRequest: AppCrtIframeApi["sendRequest"],
): Promise<boolean> => {
  if (waitingNotebooks.has(panel)) {
    return false;
  }

  waitingNotebooks.add(panel);

  console.debug(
    `${logModule} awaiting for packages to be ready before running cells...`,
  );

  try {
    // The first setup also unblocks the NotebookActions (see LoadingStateManager),
    // so let it settle. Its outcome says nothing about this notebook's kernel.
    await waitForPackagesReady().catch(() => {});

    await panel.context.ready;
    await panel.sessionContext.ready;

    const kernel = panel.sessionContext.session?.kernel;

    if (!kernel) {
      throw new NoKernelError(panel.context.path);
    }

    await waitForKernelToBePrepared(kernel);
  } catch (error) {
    console.error(
      `${logModule} Cannot run cells, package installation failed:`,
      error,
    );

    await sendMessage(
      formatMessage(messages.packageInstallationFailedTitle),
      formatMessage(messages.packageInstallationFailedBody),
      ToastType.Error,
      sendRequest,
    ).catch((messageError) => {
      console.error(
        `${logModule} Failed to show error notification:`,
        messageError,
      );
    });

    return false;
  } finally {
    waitingNotebooks.delete(panel);
  }

  console.debug(`${logModule} packages are ready, running cells...`);

  return true;
};
